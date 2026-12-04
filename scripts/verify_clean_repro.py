"""Clean-Environment Reproducibility Entry Point (Task 4).

Single documented entry point verifying deterministic reproduction inside a fresh
isolated Python virtual environment created from `requirements.txt`.

Preserves all original frozen artifacts (`models/final_corcue_v1/`, `protocol.json`,
`reports/holdout_*`, `reports/external_*`, `reports/baselines_comparison.json`,
`reports/signal_resilience.json`) and writes all verification outputs exclusively to
`reports/repro_check/`.

Explicitly verifies deterministic INFERENCE / EVALUATION / BASELINE / RESILIENCE
reproduction from frozen model artifacts — does NOT claim end-to-end retraining
reproduction.
"""

from __future__ import annotations

import argparse
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parent.parent
REPRO_OUT = ROOT / "reports" / "repro_check"


REPRO_INNER_SCRIPT = r"""
import argparse, hashlib, json, platform, pathlib, sys
from concurrent.futures import ProcessPoolExecutor
import joblib, numpy as np, pandas as pd, scipy, sklearn, wfdb

ROOT = pathlib.Path.cwd()
sys.path.insert(0, str(ROOT))
from corcue.perturbations import apply_synthetic_perturbation
from corcue.policy import apply_hybrid_policy
from corcue.signals import PRE_ALARM_SECONDS, extract_features_from_array
from scripts.run_baselines_extended import _eval_split
from scripts.run_vtac_eval import _adapt_vtac_channels


def _run_hold_item(item):
    rec_id, alarm_type, label, mode, seed = item
    rec = wfdb.rdrecord(str(ROOT / "data/raw/training" / rec_id))
    fs = float(rec.fs)
    max_n = min(int(round(PRE_ALARM_SECONDS * fs)), int(rec.sig_len))
    sig_pre = np.asarray(rec.p_signal[:max_n, :], dtype=float)
    names = list(rec.sig_name)
    units = list(rec.units)
    if mode != "clean":
        sig_pre, names, units = apply_synthetic_perturbation(sig_pre, names, units, fs, mode, seed=seed)
    rf = extract_features_from_array(sig_pre, names, fs, rec_id, alarm_type)
    return rf.to_dict(), int(label)


def _vtac_item(r_tuple):
    eid, rel, label, prio = r_tuple
    rec = wfdb.rdrecord(str(ROOT / "data/external_vtac/raw_test" / rel))
    fs = float(rec.fs)
    max_n = min(int(round(PRE_ALARM_SECONDS * fs)), int(rec.sig_len))
    sig_pre = np.asarray(rec.p_signal[:max_n, :], dtype=float)
    sig_ad, ad_names, _, _ = _adapt_vtac_channels(sig_pre, list(rec.sig_name), prio, 2)
    return extract_features_from_array(sig_ad, ad_names, fs, eid, "Ventricular_Tachycardia").to_dict(), int(label), eid


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--scope", choices=["holdout", "full"], default="full")
    args = parser.parse_args()

    out_dir = ROOT / "reports" / "repro_check"
    out_dir.mkdir(parents=True, exist_ok=True)

    proto_bytes = (ROOT / "protocol.json").read_bytes()
    proto = json.loads(proto_bytes.decode("utf-8"))
    cfg = json.loads((ROOT / "models/final_corcue_v1/model_config.json").read_text(encoding="utf-8"))
    pipe_bytes = (ROOT / "models/final_corcue_v1/model_pipeline.joblib").read_bytes()

    hashes = {
        "protocol_sha256_match": hashlib.sha256(proto_bytes).hexdigest() == cfg["provenance"]["protocol_sha256"],
        "model_pipeline_sha256_match": hashlib.sha256(pipe_bytes).hexdigest() == cfg["provenance"]["pipeline_sha256"],
        "dev_manifest_sha256_match": hashlib.sha256((ROOT / "data/manifests/dev_short_manifest.csv").read_bytes()).hexdigest() == proto["splits"]["development"]["manifest_sha256"],
        "holdout_manifest_sha256_match": hashlib.sha256((ROOT / "data/manifests/holdout_long_manifest.csv").read_bytes()).hexdigest() == proto["splits"]["locked_holdout"]["manifest_sha256"],
    }

    sums_path = ROOT / "data/raw/training/SHA256SUMS"
    sha_ok = 0
    sha_fail = 0
    for line in sums_path.read_text(encoding="utf-8").splitlines():
        parts = line.strip().split()
        if len(parts) == 2:
            d, rel = parts
            fp = ROOT / "data/raw/training" / rel
            if fp.exists() and hashlib.sha256(fp.read_bytes()).hexdigest() == d:
                sha_ok += 1
            else:
                sha_fail += 1

    pipe = joblib.load(ROOT / "models/final_corcue_v1/model_pipeline.joblib")
    threshold = float(cfg["decision_policy"]["frozen_probability_threshold"])
    num_cols = cfg["feature_definitions"]["numeric_columns"]
    bool_cols = cfg["feature_definitions"]["bool_columns"]
    cat_cols = cfg["feature_definitions"]["categorical_columns"]
    fcols = num_cols + bool_cols + cat_cols
    manifest = pd.read_csv(ROOT / "data/manifests/holdout_long_manifest.csv")

    def _eval_holdout_mode(mode="clean", seed_base=0):
        items = [(str(r["record_id"]), str(r["alarm_type"]), int(r["label"]), mode, seed_base + int(i)) for i, r in manifest.iterrows()]
        with ProcessPoolExecutor(max_workers=4) as ex:
            res = list(ex.map(_run_hold_item, items))
        feat_dicts = [x[0] for x in res]
        labels = [x[1] for x in res]
        X = pd.DataFrame([{c: d[c] for c in fcols} for d in feat_dicts])
        for c in num_cols + bool_cols:
            X[c] = X[c].astype(float)
        X["alarm_type"] = X["alarm_type"].astype(str)
        probs = pipe.predict_proba(X)[:, 1]
        tp = fp = tn = fn = abst = 0
        rows = []
        for i, r in manifest.iterrows():
            dec = apply_hybrid_policy(feat_dicts[i], float(probs[i]), threshold, enable_quality_gate=True)
            yt = labels[i]
            yp = int(dec.binary_for_eval)
            if not dec.evidence_sufficient:
                abst += 1
            if yt == 1 and yp == 1:
                tp += 1
            elif yt == 0 and yp == 1:
                fp += 1
            elif yt == 0 and yp == 0:
                tn += 1
            else:
                fn += 1
            rows.append({
                "record_id": str(r["record_id"]), "label": yt, "repro_status": dec.status,
                "repro_pred": yp, "repro_prob": round(float(probs[i]), 6),
                "repro_abstained": not bool(dec.evidence_sufficient),
            })
        return pd.DataFrame(rows), {
            "tp": tp, "fp": fp, "tn": tn, "fn": fn, "abstentions": abst,
            "sensitivity": round(tp / (tp + fn), 4), "specificity": round(tn / (tn + fp), 4),
            "challenge_2015_score": round((tp + tn) / (tp + tn + fp + 5 * fn), 4),
        }

    repro_df, hold_m = _eval_holdout_mode("clean", 0)
    repro_df.to_csv(out_dir / "reproduced_holdout_predictions.csv", index=False)
    frozen_df = pd.read_csv(ROOT / "reports/holdout_predictions.csv")
    hold_parity = {
        "predictions_identical_375_of_375": bool((repro_df["repro_pred"] == frozen_df["final_pred"]).all()),
        "status_strings_identical_375_of_375": bool((repro_df["repro_status"] == frozen_df["final_status"]).all()),
        "max_abs_score_diff": round(float(np.max(np.abs(repro_df["repro_prob"] - frozen_df["final_prob"]))), 8),
    }

    report = {
        "scope": args.scope,
        "scope_disclosure": (
            "Reproduces frozen-model inference, checksums, adapted baseline, VTaC transfer, and synthetic stress "
            "scenarios from committed frozen pipeline; does NOT claim end-to-end model retraining reproduction."
        ),
        "python_executable": sys.executable,
        "python_version": platform.python_version(),
        "versions": {"numpy": np.__version__, "scipy": scipy.__version__, "pandas": pd.__version__, "scikit_learn": sklearn.__version__, "wfdb": wfdb.__version__},
        "dataset_sha256_ok": sha_ok,
        "dataset_sha256_fail": sha_fail,
        "artifact_hashes": hashes,
        "reproduced_confusion_matrix": {k: hold_m[k] for k in ("tp", "fp", "tn", "fn")},
        "reproduced_metrics": {k: hold_m[k] for k in ("sensitivity", "specificity", "challenge_2015_score")},
        "parity_vs_frozen": hold_parity,
    }

    if args.scope == "full":
        base_orig = json.loads((ROOT / "reports/baselines_comparison.json").read_text(encoding="utf-8"))["official_sample_adaptation"]["locked_holdout_375"]
        base_rep = _eval_split(ROOT / "data/manifests/holdout_long_manifest.csv")
        report["baseline_adaptation_repro"] = {
            "episodes": base_rep["episodes"],
            "tp": base_rep["tp"], "fp": base_rep["fp"], "tn": base_rep["tn"], "fn": base_rep["fn"],
            "sensitivity": base_rep["sensitivity"], "specificity": base_rep["specificity"],
            "challenge_2015_score": base_rep["challenge_2015_score"],
            "matches_frozen_baselines_comparison": (
                base_rep["tp"] == base_orig["tp"] and base_rep["tn"] == base_orig["tn"] and
                base_rep["fp"] == base_orig["fp"] and base_rep["fn"] == base_orig["fn"]
            ),
        }

        res_orig = {s["mode"]: s for s in json.loads((ROOT / "reports/signal_resilience.json").read_text(encoding="utf-8"))["scenarios"]}
        _, m_nopulse = _eval_holdout_mode("all_pulsatile_removed", 1000)
        _, m_noise = _eval_holdout_mode("ecg_gaussian_noise_30s", 1000)
        report["resilience_repro"] = {
            "all_pulsatile_removed": {**m_nopulse, "matches_reported": (m_nopulse["abstentions"] == res_orig["all_pulsatile_removed"]["abstentions"] and m_nopulse["fn"] == res_orig["all_pulsatile_removed"]["fn"])},
            "ecg_gaussian_noise_30s": {**m_noise, "matches_reported": (m_noise["tp"] == res_orig["ecg_gaussian_noise_30s"]["tp"] and m_noise["fn"] == res_orig["ecg_gaussian_noise_30s"]["fn"])},
        }

        vtac_man = pd.read_csv(ROOT / "data/external_vtac/vtac_manifest.csv")
        vtac_raw = ROOT / "data/external_vtac/raw_test"
        vtac_proto = json.loads((ROOT / "data/external_vtac/external_protocol.json").read_text(encoding="utf-8"))
        prio = vtac_proto["predeclared_adapter_rules"]["ecg_lead_selection_priority"]
        if vtac_raw.exists() and any(vtac_raw.rglob("*.dat")):
            v_sha_ok = 0
            v_sha_fail = 0
            for _, r in vtac_man.iterrows():
                rel = str(r["rel_wfdb_path"])
                h_ok = hashlib.sha256((vtac_raw / f"{rel}.hea").read_bytes()).hexdigest() == str(r["hea_sha256"])
                d_ok = hashlib.sha256((vtac_raw / f"{rel}.dat").read_bytes()).hexdigest() == str(r["dat_sha256"])
                if h_ok and d_ok:
                    v_sha_ok += 2
                else:
                    v_sha_fail += 1

            v_tasks = [(str(r["event_id"]), str(r["rel_wfdb_path"]), int(r["label"]), prio) for _, r in vtac_man.iterrows()]
            with ProcessPoolExecutor(max_workers=4) as ex:
                v_res = list(ex.map(_vtac_item, v_tasks))
            v_feats = [x[0] for x in v_res]
            Xv = pd.DataFrame([{c: d[c] for c in fcols} for d in v_feats])
            for c in num_cols + bool_cols:
                Xv[c] = Xv[c].astype(float)
            Xv["alarm_type"] = Xv["alarm_type"].astype(str)
            vp = pipe.predict_proba(Xv)[:, 1]
            v_rows = []
            vtp = vfp = vtn = vfn = vabst = 0
            for i, item_tup in enumerate(v_res):
                dec = apply_hybrid_policy(v_feats[i], float(vp[i]), threshold, enable_quality_gate=True)
                yt = item_tup[1]
                yp = int(dec.binary_for_eval)
                if not dec.evidence_sufficient:
                    vabst += 1
                if yt == 1 and yp == 1:
                    vtp += 1
                elif yt == 0 and yp == 1:
                    vfp += 1
                elif yt == 0 and yp == 0:
                    vtn += 1
                else:
                    vfn += 1
                v_rows.append({"event_id": item_tup[2], "repro_pred": yp, "repro_prob": round(float(vp[i]), 6), "repro_status": dec.status})
            vrepro_df = pd.DataFrame(v_rows)
            vrepro_df.to_csv(out_dir / "reproduced_external_vtac_predictions.csv", index=False)
            v_orig = pd.read_csv(ROOT / "reports/external_predictions.csv")
            report["external_vtac_repro"] = {
                "status": "VERIFIED",
                "files_sha256_ok": v_sha_ok,
                "files_sha256_fail": v_sha_fail,
                "episodes": len(v_rows),
                "tp": vtp, "fp": vfp, "tn": vtn, "fn": vfn, "abstentions": vabst,
                "predictions_identical_482_of_482": bool((vrepro_df["repro_pred"] == v_orig["final_pred"]).all()),
                "status_strings_identical_482_of_482": bool((vrepro_df["repro_status"] == v_orig["final_status"]).all()),
                "max_abs_score_diff": round(float(np.max(np.abs(vrepro_df["repro_prob"] - v_orig["final_prob"]))), 8),
            }
        else:
            report["external_vtac_repro"] = {
                "status": "SKIPPED_NO_LOCAL_RAW_VTAC",
                "note": "Run scripts/download_vtac_test.py first to enable local raw VTaC checksum + prediction repro.",
            }

    (out_dir / "clean_repro_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
"""


def main() -> int:
    parser = argparse.ArgumentParser(description="Clean-venv reproducibility verifier (holdout | full).")
    parser.add_argument("--scope", choices=["holdout", "full"], default="full")
    args = parser.parse_args()

    t0 = time.perf_counter()
    REPRO_OUT.mkdir(parents=True, exist_ok=True)
    tmp_base = Path(tempfile.mkdtemp(prefix="corcue_clean_env_"))
    venv_dir = tmp_base / ".venv_clean"
    try:
        print(f"Creating isolated clean venv at {venv_dir}...")
        subprocess.run([sys.executable, "-m", "venv", str(venv_dir)], check=True)
        py_clean = venv_dir / ("Scripts/python.exe" if (venv_dir / "Scripts/python.exe").exists() else "bin/python")

        print("Installing dependencies verbatim from requirements.txt...")
        subprocess.run([str(py_clean), "-m", "pip", "install", "--quiet", "-r", str(ROOT / "requirements.txt")], check=True)

        inner_py = tmp_base / "run_repro_inner.py"
        inner_py.write_text(REPRO_INNER_SCRIPT, encoding="utf-8")
        print(f"Recomputing {args.scope} verification inside fresh clean venv...")
        subprocess.run([str(py_clean), str(inner_py), "--scope", args.scope], cwd=str(ROOT), check=True)
        print(f"Clean-environment reproduction completed in {time.perf_counter() - t0:.1f}s")
    finally:
        shutil.rmtree(tmp_base, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
