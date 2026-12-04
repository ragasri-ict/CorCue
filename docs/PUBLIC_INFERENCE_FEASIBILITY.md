# PUBLIC_INFERENCE_FEASIBILITY.md — Public Research Inference Architecture & Resource Controls

## 1. Engineering Assessment of Free Public Hosting Options

| Option | Feasibility for `corcue-hybrid-rf-v1.2.0` (`scipy` + `sklearn` + `wfdb` + `pandas`) | Trade-Offs & Verdict |
|---|---|---|
| **Vercel Static Frontend (`vercel.json`)** | **Verified & Production-Ready (`0` cold starts)** | Serves all precomputed recorded cases, External Failure Atlas, Signal Resilience lab, Evidence Passport, and client-side JSON validator with zero backend infrastructure or secrets. Never fakes live runtime inference. |
| **Vercel Python Serverless Functions** | **Impractical (`> 250 MB` unzipped bundle limit)** | Scientific stack (`numpy`, `scipy`, `scikit-learn`, `pandas`, `wfdb`) exceeds AWS Lambda/Vercel `250 MB` unzipped deployment size cap. |
| **Containerized Free-Tier Host (Docker: Hugging Face Spaces / Render Free)** | **Feasible Optional Companion (`deploy/Dockerfile.api`)** | Runs genuine FastAPI CPU inference (`281 ms` median per episode) using `uvicorn`, restricted to `1` worker and optional `VITE_API_BASE_URL` CORS origin, at the cost of `30–50s` free-tier sleep wakeups. |

## 2. Implemented Guardrails for Optional Backend Inference (`corcue/api.py`)
1. **Strict Input & Manifest Validation:** `/api/v1/verify-recorded-case` and `/api/v1/challenge-corcue` accept ONLY manifest-verified de-identified `record_id` strings (`^[abftv]\d+[sl]$`), blocking arbitrary filesystem traversal and rejecting non-public/identifiable patient inputs.
2. **Bounded Raw Waveform Endpoint:** `/api/v1/verify-alarm` enforces `MAX_REQUEST_BODY_BYTES = 14 MiB`, exact `sampling_rate_hz == 250.0`, exact `alarm_trigger_offset_sec == 300.0`, explicit channel/unit whitelists, and `[75000, 85000]` sample length bounds.
3. **Abuse & Resource Rate Limiting:** Built-in in-memory sliding-window limiter (`30` inference requests / `60s` per client IP) prevents unbounded CPU extraction floods on free-tier containers.
4. **Honest Static Separation:** Whenever FastAPI is offline or `VITE_STATIC_DEMO=true` is built, live execution triggers are explicitly disabled/labeled (`Precomputed Experimental Artifact`) rather than simulated in browser JavaScript.
