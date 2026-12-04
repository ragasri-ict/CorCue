"""Programmatic audit of the PhysioNet/CinC Challenge 2015 public dataset.

Inspects all records in data/raw/training, verifies counts, labels, channels,
sampling rates, durations, missingness, corruption, header comments, and
generates waveform verification plots for >= 20 real recordings.
"""

from __future__ import annotations

import json
from collections import Counter
from pathlib import Path
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import wfdb


RAW_DIR = Path("data/raw/training")
OUT_DIR = Path("reports")
FIG_DIR = OUT_DIR / "figures" / "audit_waveforms"


def parse_alarms(alarms_path: Path) -> pd.DataFrame:
    """Parse training/ALARMS file into a DataFrame."""
    rows = []
    for line_no, raw in enumerate(alarms_path.read_text(encoding="utf-8").splitlines(), start=1):
        line = raw.strip()
        if not line:
            continue
        parts = line.split(",")
        if len(parts) != 3:
            raise ValueError(f"Unexpected ALARMS line {line_no}: {raw!r}")
        rec_id, alarm_type, label_str = parts
        rows.append(
            {
                "record_id": rec_id,
                "alarm_type": alarm_type,
                "label": int(label_str),
                "subset_suffix": rec_id[-1],
            }
        )
    return pd.DataFrame(rows)


def audit_records(df: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """Read every header and signal record via wfdb and collect audit metrics."""
    records_meta = []
    errors = []
    channel_combos = Counter()
    channel_counts = Counter()
    units_seen = Counter()
    comments_seen = []

    for rec_id in df["record_id"]:
        rec_path = str(RAW_DIR / rec_id)
        try:
            rec = wfdb.rdrecord(rec_path)
            sig = rec.p_signal
            has_nan = bool(np.isnan(sig).any())
            has_inf = bool(np.isinf(sig).any())
            nan_channels = [
                rec.sig_name[i] for i in range(rec.n_sig) if np.isnan(sig[:, i]).any()
            ]
            # Check flatline / zero-variance channels across entire 5-min pre-alarm window
            pre_len = min(int(300 * rec.fs), rec.sig_len)
            zero_var_channels = [
                rec.sig_name[i]
                for i in range(rec.n_sig)
                if np.nanstd(sig[:pre_len, i]) < 1e-8
            ]
            sig_names_tuple = tuple(rec.sig_name)
            channel_combos[sig_names_tuple] += 1
            for name, unit in zip(rec.sig_name, rec.units):
                channel_counts[name] += 1
                units_seen[(name, unit)] += 1
            if rec.comments:
                comments_seen.append((rec_id, rec.comments))

            has_pleth = "PLETH" in rec.sig_name
            has_abp = "ABP" in rec.sig_name
            ecg_leads = [c for c in rec.sig_name if c not in ("PLETH", "ABP", "RESP")]

            records_meta.append(
                {
                    "record_id": rec_id,
                    "fs": float(rec.fs),
                    "sig_len": int(rec.sig_len),
                    "duration_sec": float(rec.sig_len) / float(rec.fs),
                    "n_sig": int(rec.n_sig),
                    "sig_names": "|".join(rec.sig_name),
                    "units": "|".join(rec.units),
                    "ecg_lead_count": len(ecg_leads),
                    "has_pleth": has_pleth,
                    "has_abp": has_abp,
                    "has_nan": has_nan,
                    "has_inf": has_inf,
                    "nan_channels": "|".join(nan_channels),
                    "zero_var_pre_alarm_channels": "|".join(zero_var_channels),
                    "load_ok": True,
                }
            )
        except Exception as exc:  # noqa: BLE001
            errors.append({"record_id": rec_id, "error": str(exc)})
            records_meta.append(
                {
                    "record_id": rec_id,
                    "fs": np.nan,
                    "sig_len": 0,
                    "duration_sec": np.nan,
                    "n_sig": 0,
                    "sig_names": "",
                    "units": "",
                    "ecg_lead_count": 0,
                    "has_pleth": False,
                    "has_abp": False,
                    "has_nan": False,
                    "has_inf": False,
                    "nan_channels": "",
                    "zero_var_pre_alarm_channels": "",
                    "load_ok": False,
                }
            )

    meta_df = pd.DataFrame(records_meta)
    merged = df.merge(meta_df, on="record_id", how="left")

    summary = {
        "total_alarms_rows": int(len(df)),
        "unique_record_ids": int(df["record_id"].nunique()),
        "duplicate_record_ids": int(len(df) - df["record_id"].nunique()),
        "loaded_ok_count": int(merged["load_ok"].sum()),
        "load_error_count": len(errors),
        "load_errors": errors,
        "suffix_counts": merged["subset_suffix"].value_counts().to_dict(),
        "duration_by_suffix": (
            merged.groupby("subset_suffix")["duration_sec"]
            .agg(["count", "min", "max", "nunique"])
            .to_dict(orient="index")
        ),
        "fs_counts": merged["fs"].value_counts(dropna=False).to_dict(),
        "label_distribution_overall": merged["label"].value_counts().to_dict(),
        "label_by_suffix": pd.crosstab(merged["subset_suffix"], merged["label"]).to_dict(),
        "alarm_type_counts": merged["alarm_type"].value_counts().to_dict(),
        "alarm_type_by_label": pd.crosstab(merged["alarm_type"], merged["label"]).to_dict(),
        "alarm_type_by_suffix_and_label": (
            merged.groupby(["subset_suffix", "alarm_type", "label"])
            .size()
            .to_dict()
        ),
        "channel_counts": dict(channel_counts),
        "channel_combos": {"|".join(k): v for k, v in channel_combos.items()},
        "units_seen": {f"{k[0]} ({k[1]})": v for k, v in units_seen.items()},
        "has_pleth_count": int(merged["has_pleth"].sum()),
        "has_abp_count": int(merged["has_abp"].sum()),
        "has_both_pleth_abp": int((merged["has_pleth"] & merged["has_abp"]).sum()),
        "has_neither_pleth_nor_abp": int((~merged["has_pleth"] & ~merged["has_abp"]).sum()),
        "has_nan_count": int(merged["has_nan"].sum()),
        "has_inf_count": int(merged["has_inf"].sum()),
        "records_with_zero_var_channel": int((merged["zero_var_pre_alarm_channels"] != "").sum()),
        "header_comments_count": len(comments_seen),
        "header_comments_sample": comments_seen[:5],
    }
    # Convert tuple keys in alarm_type_by_suffix_and_label to strings for JSON
    summary["alarm_type_by_suffix_and_label"] = {
        f"{k[0]}__{k[1]}__label_{k[2]}": int(v)
        for k, v in summary["alarm_type_by_suffix_and_label"].items()
    }
    return merged, summary


def plot_sample_records(merged: pd.DataFrame, count: int = 24) -> list[str]:
    """Generate real waveform plots for >= 20 records across all alarm types and labels."""
    FIG_DIR.mkdir(parents=True, exist_ok=True)
    # Prefer short ('s') records first, balanced across 5 alarm types and true/false labels,
    # prioritizing records that have both PLETH and ABP where possible.
    selected_rows = []
    short_ok = merged[(merged["load_ok"]) & (merged["subset_suffix"] == "s")].copy()
    short_ok["has_both"] = short_ok["has_pleth"] & short_ok["has_abp"]
    for alarm_type in sorted(short_ok["alarm_type"].unique()):
        for label in [1, 0]:
            sub = short_ok[
                (short_ok["alarm_type"] == alarm_type) & (short_ok["label"] == label)
            ].sort_values(by=["has_both", "has_abp", "has_pleth"], ascending=False)
            if not sub.empty:
                selected_rows.append(sub.iloc[0])
                if len(sub) > 1 and len(selected_rows) < count:
                    selected_rows.append(sub.iloc[1])
    # Deduplicate and cap/fill to `count`
    seen_ids = set()
    final_rows = []
    for r in selected_rows:
        if r["record_id"] not in seen_ids:
            seen_ids.add(r["record_id"])
            final_rows.append(r)
    for _, r in short_ok.iterrows():
        if len(final_rows) >= count:
            break
        if r["record_id"] not in seen_ids:
            seen_ids.add(r["record_id"])
            final_rows.append(r)

    saved_paths = []
    for row in final_rows[:count]:
        rec_id = row["record_id"]
        rec = wfdb.rdrecord(str(RAW_DIR / rec_id))
        fs = rec.fs
        # Plot last 20 seconds prior to alarm (280s to 300s) so individual beats are legible
        start_sec = 280.0
        end_sec = min(300.0, rec.sig_len / fs)
        i0 = int(start_sec * fs)
        i1 = int(end_sec * fs)
        t = np.arange(i0, i1) / fs

        n_ch = rec.n_sig
        fig, axes = plt.subplots(n_ch, 1, figsize=(11, 2.1 * n_ch), sharex=True)
        if n_ch == 1:
            axes = [axes]
        label_txt = "TRUE ALARM (1)" if row["label"] == 1 else "FALSE ALARM (0)"
        fig.suptitle(
            f"{rec_id} | {row['alarm_type']} | {label_txt} | fs={fs} Hz | Window {start_sec:.0f}-{end_sec:.0f}s",
            fontsize=11,
            fontweight="bold",
        )
        for idx, ax in enumerate(axes):
            sig = rec.p_signal[i0:i1, idx]
            ax.plot(t, sig, linewidth=0.9, color="#1f4e78")
            ax.axvline(290.0, color="#b22222", linestyle="--", linewidth=0.9, alpha=0.8, label="EC13 onset start (290s)")
            ax.set_ylabel(f"{rec.sig_name[idx]}\n({rec.units[idx]})", fontsize=9)
            ax.grid(True, alpha=0.25)
            if idx == 0:
                ax.legend(loc="upper right", fontsize=8)
        axes[-1].set_xlabel("Time from record start (s)", fontsize=9)
        fig.tight_layout(rect=[0, 0, 1, 0.96])
        out_file = FIG_DIR / f"{rec_id}_{row['alarm_type']}_label{row['label']}.png"
        fig.savefig(out_file, dpi=130)
        plt.close(fig)
        saved_paths.append(str(out_file))
    return saved_paths


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    alarms_path = RAW_DIR / "ALARMS"
    records_path = RAW_DIR / "RECORDS"
    if not alarms_path.exists():
        print(f"ERROR: {alarms_path} not found.", file=sys.stderr)
        return 1

    df = parse_alarms(alarms_path)
    records_list = [
        line.strip() for line in records_path.read_text(encoding="utf-8").splitlines() if line.strip()
    ] if records_path.exists() else []

    merged, summary = audit_records(df)
    summary["records_file_count"] = len(records_list)
    summary["records_match_alarms_exactly"] = set(records_list) == set(df["record_id"])

    # Also check whether any extra .hea files exist not in ALARMS
    hea_stems = {p.stem for p in RAW_DIR.glob("*.hea")}
    summary["hea_file_count"] = len(hea_stems)
    summary["hea_matches_alarms_exactly"] = hea_stems == set(df["record_id"])

    merged.to_csv(OUT_DIR / "dataset_audit.csv", index=False)
    plot_paths = plot_sample_records(merged, count=24)
    summary["generated_plots_count"] = len(plot_paths)
    summary["generated_plots"] = plot_paths

    (OUT_DIR / "dataset_audit_summary.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )
    print(json.dumps({k: v for k, v in summary.items() if k != "generated_plots"}, indent=2))
    print(f"Generated {len(plot_paths)} plots in {FIG_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
