"""Freeze the Corcue research protocol and immutable SHA-256 split manifests.

Verifies the population split between short ('s', 300s real-time) and long
('l', 330s retrospective) records from the audit output, computes SHA-256
checksums for all record files, and writes protocol.json + immutable CSV manifests.
"""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
import sys

import pandas as pd


RAW_DIR = Path("data/raw/training")
AUDIT_CSV = Path("reports/dataset_audit.csv")
MANIFEST_DIR = Path("data/manifests")
PROTOCOL_PATH = Path("protocol.json")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def build_manifest(df: pd.DataFrame, out_path: Path) -> str:
    rows = []
    for _, row in df.sort_values("record_id").iterrows():
        rec_id = row["record_id"]
        hea_path = RAW_DIR / f"{rec_id}.hea"
        mat_path = RAW_DIR / f"{rec_id}.mat"
        dat_path = RAW_DIR / f"{rec_id}.dat"
        sig_path = mat_path if mat_path.exists() else dat_path
        rows.append(
            {
                "record_id": rec_id,
                "alarm_type": row["alarm_type"],
                "label": int(row["label"]),
                "subset_suffix": row["subset_suffix"],
                "fs": float(row["fs"]),
                "sig_len": int(row["sig_len"]),
                "duration_sec": float(row["duration_sec"]),
                "sig_names": row["sig_names"],
                "hea_sha256": sha256_file(hea_path),
                "signal_file": sig_path.name,
                "signal_sha256": sha256_file(sig_path),
            }
        )
    out_df = pd.DataFrame(rows)
    out_df.to_csv(out_path, index=False)
    return sha256_file(out_path)


def main() -> int:
    if not AUDIT_CSV.exists():
        print(f"ERROR: {AUDIT_CSV} not found. Run scripts/audit_dataset.py first.", file=sys.stderr)
        return 1

    df = pd.read_csv(AUDIT_CSV)
    if not df["load_ok"].all():
        print("ERROR: Not all records loaded cleanly during audit.", file=sys.stderr)
        return 1

    dev_df = df[df["subset_suffix"] == "s"].copy()
    holdout_df = df[df["subset_suffix"] == "l"].copy()

    # Verify duration boundary consistency with official documentation
    assert len(dev_df) == 375, f"Expected 375 short dev records, found {len(dev_df)}"
    assert len(holdout_df) == 375, f"Expected 375 long holdout records, found {len(holdout_df)}"
    assert (dev_df["duration_sec"] == 300.0).all(), "Short records must be exactly 300.0s"
    assert (holdout_df["duration_sec"] == 330.0).all(), "Long records must be exactly 330.0s"

    MANIFEST_DIR.mkdir(parents=True, exist_ok=True)
    dev_manifest = MANIFEST_DIR / "dev_short_manifest.csv"
    holdout_manifest = MANIFEST_DIR / "holdout_long_manifest.csv"

    dev_sha = build_manifest(dev_df, dev_manifest)
    holdout_sha = build_manifest(holdout_df, holdout_manifest)

    protocol = {
        "protocol_version": "1.0.0",
        "frozen_at_utc": datetime.now(timezone.utc).isoformat(),
        "dataset": {
            "name": "PhysioNet/Computing in Cardiology Challenge 2015",
            "version": "1.0.0",
            "doi": "10.13026/c9fg-a467",
            "url": "https://physionet.org/content/challenge-2015/1.0.0/",
            "license": "Open Data Commons Attribution License v1.0 (ODC-By v1.0)",
            "total_public_records": int(len(df)),
            "sampling_rate_hz": 250,
        },
        "pre_alarm_boundary": {
            "max_duration_seconds": 300.0,
            "max_samples_at_250hz": 75000,
            "alarm_trigger_time_sec": 300.0,
            "ansi_aami_ec13_onset_window_sec": [290.0, 300.0],
            "post_alarm_data_prohibited": True,
        },
        "splits": {
            "development": {
                "name": "short_realtime",
                "record_suffix": "s",
                "record_count": int(len(dev_df)),
                "true_alarms": int((dev_df["label"] == 1).sum()),
                "false_alarms": int((dev_df["label"] == 0).sum()),
                "manifest_path": str(dev_manifest).replace("\\", "/"),
                "manifest_sha256": dev_sha,
            },
            "locked_holdout": {
                "name": "long_retrospective_truncated_to_300s",
                "record_suffix": "l",
                "record_count": int(len(holdout_df)),
                "true_alarms": int((holdout_df["label"] == 1).sum()),
                "false_alarms": int((holdout_df["label"] == 0).sum()),
                "manifest_path": str(holdout_manifest).replace("\\", "/"),
                "manifest_sha256": holdout_sha,
                "locked": True,
                "prohibited_uses": [
                    "feature_selection",
                    "hyperparameter_tuning",
                    "threshold_selection",
                    "model_selection",
                ],
            },
        },
        "patient_grouping_limitations": (
            "Official PhysioNet Challenge 2015 documentation states that the short ('s') and long ('l') "
            "subsets are drawn from mutually exclusive patient populations, ensuring zero patient leakage "
            "between development and locked holdout. However, individual patient identifiers are not "
            "exposed in record filenames or WFDB headers, and up to 3 alarms per category (at least 5 min apart) "
            "may originate from the same patient within a given subset. Therefore, internal cross-validation "
            "within the development set cannot group by patient ID and must acknowledge potential within-patient correlation."
        ),
        "safety_mandate": {
            "never_suppress_dismiss_or_override_alarms": True,
            "permitted_output_states": [
                "Corroborating evidence",
                "Discordant evidence — manual review",
                "Insufficient evidence — manual review",
            ],
        },
    }

    PROTOCOL_PATH.write_text(json.dumps(protocol, indent=2), encoding="utf-8")
    print(f"Protocol frozen to {PROTOCOL_PATH}")
    print(f"Dev manifest SHA-256: {dev_sha}")
    print(f"Holdout manifest SHA-256: {holdout_sha}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
