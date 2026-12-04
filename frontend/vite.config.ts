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

  const attachMiddleware = (middlewares: { use: (path: string, fn: (req: unknown, res: { setHeader: (k: string, v: string) => void; end: (s: string) => void }) => void) => void }) => {
    middlewares.use("/api/evidence-lab", (_req, res) => {
      const protocol = readJsonIfExists(path.join(repoRoot, "protocol.json"));
      const datasetAudit = readJsonIfExists(path.join(repoRoot, "reports", "dataset_audit_summary.json"));
      const devBaselines = readJsonIfExists(path.join(repoRoot, "reports", "dev_baselines_summary.json"));
      const holdoutEval =
        readJsonIfExists(path.join(repoRoot, "reports", "holdout_evaluation.json")) ??
        readJsonIfExists(path.join(repoRoot, "reports", "holdout_results.json")) ??
        readJsonIfExists(path.join(repoRoot, "reports", "final_holdout_summary.json"));

      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(
        JSON.stringify({
          protocol,
          dataset_audit: datasetAudit,
          dev_baselines: devBaselines,
          holdout_results: holdoutEval,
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
  },
});
