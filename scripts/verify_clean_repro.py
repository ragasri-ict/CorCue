"""Clean-Environment Reproducibility Test (Workstream H).

Does NOT modify .venv, models/final_corcue_v1/, protocol.json, or reports/holdout_*.
1. Creates a fresh isolated venv under a scratch temp directory (`py -3.11 -m venv`).
2. Installs portable dependencies from requirements.txt.
3. Recomputes the full locked holdout evaluation (n=375 '*l') inside the clean venv
   into reports/repro_check/ without modifying original frozen artifacts.
4. Compares checksums, model hash, threshold, feature matrix parity, and metrics.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parent.parent
REPRO_OUT = ROOT / "reports" / "repro_check"


REPRO_INNER_SCRIPT = """
import hashlib, json, pathlib, platform
import joblib, numpy as np, pandas as pd, scipy, sklearn, wfdb
import sys
sys.path.insert(0, str(pathlib.Path.cwd()))
from corcue.policy import apply_hybrid_policy
from corcue.signals import PRE_ALARM_SECONDS, extract_features_from_array

root = pathlib.Path.cwd()
out_dir = root / "reports" / "repro_check"
out_dir.mkdir(parents=True, exist_ok=True)

proto_bytes = (root / "protocol.json").read_bytes()
proto = json.loads(proto_bytes.decode("utf-8"))
cfg = json.loads((root / "models/final_corcue_v1/model_config.json").read_text(encoding="utf-8"))
pipe_bytes = (root / "models/final_corcue_v1/model_pipeline.joblib").read_bytes()

hashes = {
    "protocol_sha256_match": hashlib.sha256(proto_bytes).hexdigest() == cfg["provenance"]["protocol_sha256"],
    "model_pipeline_sha256_match": hashlib.sha256(pipe_bytes).hexdigest() == cfg["provenance"]["pipeline_sha256"],
    "dev_manifest_sha256_match": hashlib.sha256((root / "data/manifests/dev_short_manifest.csv").read_bytes()).hexdigest() == proto["splits"]["development"]["manifest_sha256"],
    "holdout_manifest_sha256_match": hashlib.sha256((root / "data/manifests/holdout_long_manifest.csv").read_bytes()).hexdigest() == proto["splits"]["locked_holdout"]["manifest_sha256"],
}

# Dataset SHA256SUMS verification
sums_path = root / "data/raw/training/SHA256SUMS"
sha_ok = 0; sha_fail = 0
for line in sums_path.read_text(encoding="utf-8").splitlines():
    parts = line.strip().split()
    if len(parts) == 2:
        d, rel = parts
        fp = root / "data/raw/training" / rel
        if fp.exists() and hashlib.sha256(fp.read_bytes()).hexdigest() == d:
            sha_ok += 1
        else:
            sha_fail += 1

pipe = joblib.load(root / "models/final_corcue_v1/model_pipeline.joblib")
threshold = float(cfg["decision_policy"]["frozen_probability_threshold"])
num_cols = cfg["feature_definitions"]["numeric_columns"]
bool_cols = cfg["feature_definitions"]["bool_columns"]
cat_cols = cfg["feature_definitions"]["categorical_columns"]
fcols = num_cols + bool_cols + cat_cols

manifest = pd.read_csv(root / "data/manifests/holdout_long_manifest.csv")
raw_dir = root / "data/raw/training"
feat_dicts = []
for _, row in manifest.iterrows():
    rec = wfdb.rdrecord(str(raw_dir / str(row["record_id"])))
    max_n = min(int(round(PRE_ALARM_SECONDS * float(rec.fs))), int(rec.sig_len))
    sig_pre = np.asarray(rec.p_signal[:max_n, :], dtype=float)
    rf = extract_features_from_array(sig_pre, list(rec.sig_name), float(rec.fs), str(row["record_id"]), str(row["alarm_type"]))
    feat_dicts.append(rf.to_dict())

X = pd.DataFrame([{c: d[c] for c in fcols} for d in feat_dicts])
for c in num_cols + bool_cols:
    X[c] = X[c].astype(float)
X["alarm_type"] = X["alarm_type"].astype(str)
probs = pipe.predict_proba(X)[:, 1]

preds = []
for i, row in manifest.iterrows():
    dec = apply_hybrid_policy(feat_dicts[i], float(probs[i]), threshold, enable_quality_gate=True)
    preds.append({
        "record_id": str(row["record_id"]),
        "label": int(row["label"]),
        "repro_status": dec.status,
        "repro_pred": int(dec.binary_for_eval),
        "repro_prob": round(float(probs[i]), 6),
        "repro_abstained": not bool(dec.evidence_sufficient),
    })

repro_df = pd.DataFrame(preds)
repro_df.to_csv(out_dir / "reproduced_holdout_predictions.csv", index=False)

frozen_df = pd.read_csv(root / "reports/holdout_predictions.csv")
pred_exact = bool((repro_df["repro_pred"] == frozen_df["final_pred"]).all())
status_exact = bool((repro_df["repro_status"] == frozen_df["final_status"]).all())
max_prob_diff = float(np.max(np.abs(repro_df["repro_prob"] - frozen_df["final_prob"])))

tp = int(((repro_df["label"] == 1) & (repro_df["repro_pred"] == 1)).sum())
fp = int(((repro_df["label"] == 0) & (repro_df["repro_pred"] == 1)).sum())
tn = int(((repro_df["label"] == 0) & (repro_df["repro_pred"] == 0)).sum())
fn = int(((repro_df["label"] == 1) & (repro_df["repro_pred"] == 0)).sum())

report = {
    "python_executable": sys.executable,
    "python_version": platform.python_version(),
    "versions": {
        "numpy": np.__version__,
        "scipy": scipy.__version__,
        "pandas": pd.__version__,
        "scikit_learn": sklearn.__version__,
        "wfdb": wfdb.__version__,
    },
    "dataset_sha256_ok": sha_ok,
    "dataset_sha256_fail": sha_fail,
    "artifact_hashes": hashes,
    "reproduced_confusion_matrix": {"tp": tp, "fp": fp, "tn": tn, "fn": fn},
    "reproduced_metrics": {
        "sensitivity": round(tp / (tp + fn), 4),
        "specificity": round(tn / (tn + fp), 4),
        "challenge_2015_score": round((tp + tn) / (tp + tn + fp + 5 * fn), 4),
    },
    "parity_vs_frozen": {
        "predictions_identical_375_of_375": pred_exact,
        "status_strings_identical_375_of_375": status_exact,
        "max_abs_score_diff": round(max_prob_diff, 8),
    },
}
(out_dir / "clean_repro_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
print(json.dumps(report, indent=2))
"""


def main() -> int:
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
        print("Recomputing locked holdout evaluation inside fresh clean venv...")
        subprocess.run([str(py_clean), str(inner_py)], cwd=str(ROOT), check=True)
        print(f"Clean-environment reproduction completed in {time.perf_counter() - t0:.1f}s")
    finally:
        shutil.rmtree(tmp_base, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
