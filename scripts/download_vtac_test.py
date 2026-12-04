"""Resumable, SHA-256 verified downloader for the official VTaC v1.1 test split.

Downloads ONLY the official 'test' partition defined in benchmark_data_split.csv
(482 VT alarm episodes across 226 patient records) from PhysioNet vtac/1.1/annotated_waveforms/.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib
import json
from pathlib import Path
import time

import pandas as pd
import requests

ROOT = Path(__file__).resolve().parent.parent
META_DIR = ROOT / "data" / "external_vtac" / "meta"
RAW_TEST_DIR = ROOT / "data" / "external_vtac" / "raw_test"
BASE_URL = "https://physionet.org/files/vtac/1.1"


def _parse_sha256_map(sha_path: Path) -> dict[str, str]:
    sha_map: dict[str, str] = {}
    for line in sha_path.read_text(encoding="utf-8").splitlines():
        parts = line.strip().split()
        if len(parts) == 2:
            digest, rel = parts
            sha_map[rel] = digest
    return sha_map


def _download_one(rel_path: str, expected_sha: str | None) -> tuple[str, str, str]:
    dst = RAW_TEST_DIR / rel_path
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists() and expected_sha is not None:
        if hashlib.sha256(dst.read_bytes()).hexdigest() == expected_sha:
            return rel_path, "cached_ok", ""

    url = f"{BASE_URL}/{rel_path}"
    for attempt in range(3):
        try:
            r = requests.get(url, timeout=45)
            if r.status_code != 200:
                if attempt == 2:
                    return rel_path, f"http_{r.status_code}", ""
                time.sleep(0.5 * (attempt + 1))
                continue
            data = r.content
            if expected_sha is not None:
                actual = hashlib.sha256(data).hexdigest()
                if actual != expected_sha:
                    if attempt == 2:
                        return rel_path, "sha_mismatch", f"{actual} != {expected_sha}"
                    time.sleep(0.5)
                    continue
            dst.write_bytes(data)
            return rel_path, "downloaded_ok", ""
        except Exception as exc:
            if attempt == 2:
                return rel_path, "error", str(exc)
            time.sleep(1.0 * (attempt + 1))
    return rel_path, "error", "unknown"


def main() -> int:
    splits = pd.read_csv(META_DIR / "v1.1_benchmark_data_split.csv")
    labels = pd.read_csv(META_DIR / "v1.1_event_labels.csv")
    merged = splits.merge(labels, on=["record", "event"], how="inner")
    test_df = merged[merged["split"] == "test"].sort_values(["record", "event"]).reset_index(drop=True)

    sha_map = _parse_sha256_map(META_DIR / "v1.1_SHA256SUMS.txt")
    tasks: list[tuple[str, str | None]] = []
    manifest_rows = []

    for _, row in test_df.iterrows():
        rec = str(row["record"])
        ev = str(row["event"])
        label_bool = bool(row["decision"])
        rel_base = f"annotated_waveforms/{rec}/{ev}"
        for ext in (".hea", ".dat"):
            rel_file = f"{rel_base}{ext}"
            tasks.append((rel_file, sha_map.get(rel_file)))
        manifest_rows.append(
            {
                "event_id": ev,
                "patient_record_id": rec,
                "split": "test",
                "vtac_version": "1.1",
                "alarm_type": "Ventricular_Tachycardia",
                "label": 1 if label_bool else 0,
                "decision_bool": label_bool,
                "rel_wfdb_path": rel_base,
                "hea_sha256": sha_map.get(f"{rel_base}.hea", ""),
                "dat_sha256": sha_map.get(f"{rel_base}.dat", ""),
            }
        )

    manifest_df = pd.DataFrame(manifest_rows)
    manifest_path = ROOT / "data" / "external_vtac" / "vtac_manifest.csv"
    manifest_df.to_csv(manifest_path, index=False)

    print(
        f"Prepared {manifest_path}: {len(manifest_df)} test events "
        f"({manifest_df['patient_record_id'].nunique()} unique patient records, "
        f"True={int((manifest_df['label']==1).sum())}, False={int((manifest_df['label']==0).sum())})."
    )
    print(f"Downloading / verifying {len(tasks)} WFDB files with 8 workers...")

    counts: dict[str, int] = {}
    failures: list[dict[str, str]] = []
    t0 = time.perf_counter()
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = [ex.submit(_download_one, rel, sha) for rel, sha in tasks]
        for i, fut in enumerate(as_completed(futs), 1):
            rel, status, msg = fut.result()
            counts[status] = counts.get(status, 0) + 1
            if status not in ("cached_ok", "downloaded_ok"):
                failures.append({"file": rel, "status": status, "error": msg})
            if i % 150 == 0 or i == len(tasks):
                print(f"  progress {i}/{len(tasks)} ({time.perf_counter() - t0:.1f}s): {counts}")

    summary = {
        "vtac_version": "1.1",
        "split": "test",
        "events_expected": len(manifest_df),
        "patient_records_expected": int(manifest_df["patient_record_id"].nunique()),
        "files_expected": len(tasks),
        "status_counts": counts,
        "failures": failures,
        "elapsed_sec": round(time.perf_counter() - t0, 2),
    }
    (ROOT / "data" / "external_vtac" / "download_audit.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
