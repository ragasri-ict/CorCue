import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

function readJsonIfExists(filePath: string): unknown | null {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, "utf-8"));
    }
  } catch {
    return null;
  }
  return null;
}

function corcueArtifactsPlugin(): Plugin {
  const repoRoot = path.resolve(__dirname, "..");

  const attachMiddleware = (middlewares: {
    use: (
      path: string,
      fn: (req: unknown, res: { setHeader: (k: string, v: string) => void; end: (s: string) => void }) => void
    ) => void;
  }) => {
    middlewares.use("/api/evidence-lab", (_req, res) => {
      const protocol = readJsonIfExists(path.join(repoRoot, "protocol.json"));
      const datasetAudit = readJsonIfExists(path.join(repoRoot, "reports", "dataset_audit_summary.json"));
      const devBaselines = readJsonIfExists(path.join(repoRoot, "reports", "dev_baselines_summary.json"));
      const phase2Dev = readJsonIfExists(path.join(repoRoot, "reports", "phase2_dev_experiments.json"));
      const holdoutEval = readJsonIfExists(path.join(repoRoot, "reports", "holdout_evaluation.json"));
      const failureAnalysis = readJsonIfExists(path.join(repoRoot, "reports", "holdout_failure_analysis.json"));
      const selectedDemos = readJsonIfExists(path.join(repoRoot, "reports", "selected_demonstration_cases.json"));
      const modelConfig = readJsonIfExists(path.join(repoRoot, "models", "final_corcue_v1", "model_config.json"));
      const baselinesComparison = readJsonIfExists(path.join(repoRoot, "reports", "baselines_comparison.json"));
      const externalValidation = readJsonIfExists(path.join(repoRoot, "reports", "external_results.json"));
      const failureAtlas = readJsonIfExists(path.join(repoRoot, "reports", "failure_atlas.json"));
      const signalResilience = readJsonIfExists(path.join(repoRoot, "reports", "signal_resilience.json"));
      const cpuLatencyProfile = readJsonIfExists(path.join(repoRoot, "reports", "cpu_latency_profile.json"));

      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(
        JSON.stringify({
          protocol,
          dataset_audit: datasetAudit,
          dev_baselines: devBaselines,
          phase2_dev_experiments: phase2Dev,
          holdout_results: holdoutEval,
          failure_analysis: failureAnalysis,
          selected_demonstration_cases: selectedDemos,
          model_metadata: modelConfig,
          baselines_comparison: baselinesComparison,
          external_validation: externalValidation,
          failure_atlas: failureAtlas,
          signal_resilience: signalResilience,
          cpu_latency_profile: cpuLatencyProfile,
        })
      );
    });
  };

  return {
    name: "corcue-read-only-artifacts",
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [react(), corcueArtifactsPlugin()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api/v1": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
});
