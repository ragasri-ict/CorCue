"""Three-Level Judge-Verifiable Proof Harness for CorCue.

Levels:
  --level 1 : Immediate zero-raw verification (<1s) using committed CSV predictions,
              model metadata, and SHA-256 artifact hashes. Verifies all primary/external
              denominators, confusion matrices, and report consistency.
  --level 2 : Real inference verification (actual feature extraction + frozen RF weights +
              policy gates + experimental v1.3.0-exp mitigation) across representative
              showcase episodes (v579l, v179l, a185l, v221l, v133l). Uses local WFDB if
              present or fetches single open-access PhysioNet files on demand (or --api-url).
  --level 3 : Prints and optionally runs complete dataset checksums, full holdout/VTaC/stress
              reproduction (verify_clean_repro.py --scope full), and Dev retraining parity
              (run_redteam_verification.py).
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import brier_score_loss, confusion_matrix, roc_auc_score

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from corcue.api import _load_wfdb_record, _run_frozen_inference  # noqa: E402
from corcue.perturbations import apply_synthetic_perturbation  # noqa: E402


def run_level_1() -> int:
    print("=== LEVEL 1: IMMEDIATE METRIC & ARTIFACT HASH VERIFICATION ===")
    proto = json.loads((ROOT / "protocol.json").read_text(encoding="utf-8"))
    cfg = json.loads((ROOT / "models/final_corcue_v1/model_config.json").read_text(encoding="utf-8"))
    hold_eval = json.loads((ROOT / "reports/holdout_evaluation.json").read_text(encoding="utf-8"))
    ext_eval = json.loads((ROOT / "reports/external_results.json").read_text(encoding="utf-8"))
    hold_df = pd.read_csv(ROOT / "reports/holdout_predictions.csv")
    ext_df = pd.read_csv(ROOT / "reports/external_predictions.csv")

    pipe_sha = hashlib.sha256((ROOT / "models/final_corcue_v1/model_pipeline.joblib").read_bytes()).hexdigest()
    dev_sha = hashlib.sha256((ROOT / "data/manifests/dev_short_manifest.csv").read_bytes()).hexdigest()
    hold_sha = hashlib.sha256((ROOT / "data/manifests/holdout_long_manifest.csv").read_bytes()).hexdigest()

    assert pipe_sha == hold_eval["model_metadata"]["pipeline_sha256"]
    assert dev_sha == proto["splits"]["development"]["manifest_sha256"]
    assert hold_sha == proto["splits"]["locked_holdout"]["manifest_sha256"]
    assert dev_sha == cfg["provenance"]["dev_manifest_sha256"]

    yt_h, yp_h = hold_df["label"].to_numpy(int), hold_df["final_pred"].to_numpy(int)
    tn_h, fp_h, fn_h, tp_h = confusion_matrix(yt_h, yp_h, labels=[0, 1]).ravel()
    hm = hold_eval["final_model_holdout"]
    assert (tp_h, fp_h, tn_h, fn_h) == (hm["tp"], hm["fp"], hm["tn"], hm["fn"])
    score_h = (tp_h + tn_h) / (tp_h + tn_h + fp_h + 5 * fn_h)
    auroc_h = float(roc_auc_score(yt_h, hold_df["final_prob"]))

    yt_e, yp_e = ext_df["label"].to_numpy(int), ext_df["final_pred"].to_numpy(int)
    tn_e, fp_e, fn_e, tp_e = confusion_matrix(yt_e, yp_e, labels=[0, 1]).ravel()
    vm = ext_eval["vtac_test_metrics"]
    assert (tp_e, fp_e, tn_e, fn_e) == (vm["tp"], vm["fp"], vm["tn"], vm["fn"])
    score_e = (tp_e + tn_e) / (tp_e + tn_e + fp_e + 5 * fn_e)

    print(f"[OK] Frozen pipeline SHA-256 : {pipe_sha}")
    print(f"[OK] Holdout (n={len(hold_df)})        : TP={tp_h} FP={fp_h} TN={tn_h} FN={fn_h} | Sens={tp_h/(tp_h+fn_h)*100:.2f}% Spec={tn_h/(tn_h+fp_h)*100:.2f}% Score={score_h:.4f} AUROC={auroc_h:.4f}")
    print(f"[OK] External VTaC (n={len(ext_df)})   : TP={tp_e} FP={fp_e} TN={tn_e} FN={fn_e} | Sens={tp_e/(tp_e+fn_e)*100:.2f}% Spec={tn_e/(tn_e+fp_e)*100:.2f}% Score={score_e:.4f}")
    print("Note: Level 1 verifies frozen predictions and artifact integrity (not raw signal inference or retraining).")
    return 0


def run_level_2() -> int:
    print("\n=== LEVEL 2: ACTUAL 75,000-SAMPLE RUNTIME INFERENCE VERIFICATION (5 SHOWCASE CASES) ===")
    hold_man = pd.read_csv(ROOT / "data/manifests/holdout_long_manifest.csv").set_index("record_id")
    hold_ref = pd.read_csv(ROOT / "reports/holdout_predictions.csv").set_index("record_id")

    for rid, expected_desc in [
        ("v579l", "Correctly corroborated genuine VT"),
        ("v179l", "Correctly flagged discordant false VT"),
        ("a185l", "Quality-gated insufficient evidence"),
        ("v221l", "Genuine missed VT alarm (FN audit)"),
    ]:
        rec = _load_wfdb_record(rid)
        fs = float(rec.fs)
        sig = np.asarray(rec.p_signal[:75000, :], dtype=float)
        resp = _run_frozen_inference(rid, str(hold_man.loc[rid, "alarm_type"]), sig, list(rec.sig_name), list(rec.units), fs)
        ref = hold_ref.loc[rid]
        assert resp["status"] == ref["final_status"], f"Mismatch status on {rid}"
        assert abs(float(resp["corroboration_score"]) - float(ref["final_prob"])) < 1e-3
        print(f"[OK] {rid} ({expected_desc}): {resp['status']} (score={resp['corroboration_score']:.4f}, samples={resp['provenance']['samples_used']})")

    # Controlled corruption + experimental mitigation on v133l
    rec_133 = _load_wfdb_record("v133l")
    sig_133 = np.asarray(rec_133.p_signal[:75000, :], dtype=float)
    r_clean = _run_frozen_inference("v133l", "Ventricular_Tachycardia", sig_133, list(rec_133.sig_name), list(rec_133.units), float(rec_133.fs))
    sig_mod, mod_n, mod_u = apply_synthetic_perturbation(sig_133, list(rec_133.sig_name), list(rec_133.units), float(rec_133.fs), "ecg_gaussian_noise_30s", seed=1337)
    r_frozen_mod = _run_frozen_inference("v133l", "Ventricular_Tachycardia", sig_mod, mod_n, mod_u, float(rec_133.fs), use_experimental_policy=False)
    r_exp_mod = _run_frozen_inference("v133l", "Ventricular_Tachycardia", sig_mod, mod_n, mod_u, float(rec_133.fs), use_experimental_policy=True)
    assert r_clean["status"] == "Corroborating evidence"
    assert r_frozen_mod["status"] == "Discordant evidence — manual review"
    assert r_exp_mod["status"] == "Insufficient evidence — manual review"
    print(f"[OK] v133l 0.35mV ECG Noise Failure & Exp Gate: clean={r_clean['status']} -> frozen_noisy={r_frozen_mod['status']} -> exp_v1.3={r_exp_mod['status']}")
    return 0


def run_level_3(execute: bool) -> int:
    print("\n=== LEVEL 3: FULL DATASET, CLEAN-ENV & RETRAINING REPRODUCTION ===")
    cmds = [
        [sys.executable, str(ROOT / "scripts/run_redteam_verification.py")],
        [sys.executable, str(ROOT / "scripts/compute_statistical_supplement.py")],
        [sys.executable, str(ROOT / "scripts/verify_clean_repro.py"), "--scope", "full"],
    ]
    for c in cmds:
        print("Command:", " ".join(c))
    if execute:
        for c in cmds:
            rc = subprocess.run(c, check=False).returncode
            if rc != 0:
                return rc
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--level", choices=["1", "2", "3", "all"], default="1")
    ap.add_argument("--execute-level3", action="store_true")
    args = ap.parse_args()

    rc = 0
    if args.level in ("1", "all"):
        rc |= run_level_1()
    if args.level in ("2", "all"):
        rc |= run_level_2()
    if args.level in ("3", "all"):
        rc |= run_level_3(execute=args.execute_level3)
    return rc


if __name__ == "__main__":
    raise SystemExit(main())
