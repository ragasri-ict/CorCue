import { useEffect, useRef, useState } from "react";
import type { CaseDetail, CaseIndexItem, EvidenceLabData, ModelId, VerificationResponse } from "./types/contract";
import { CorcueLogo } from "./components/ui/CorcueLogo";
import { SafetyBanner } from "./components/ui/SafetyBanner";
import { CaseQueue } from "./components/workspace/CaseQueue";
import { WaveformViewer } from "./components/workspace/WaveformViewer";
import { EvidenceInspector } from "./components/workspace/EvidenceInspector";
import { EvidencePassportModal, type ChallengeAuditMeta } from "./components/workspace/EvidencePassportModal";
import { CustomUploadModal } from "./components/workspace/CustomUploadModal";
import { EvidenceLab } from "./components/evidence/EvidenceLab";
import { ChallengeCorcueView } from "./components/challenge/ChallengeCorcueView";

type ActiveTab = "workspace" | "challenge" | "evidence";
const API_BASE_URL = String(import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export interface BackendHealth {
  checked: boolean;
  online: boolean;
  rawAvailable: boolean;
  recordedCaseAvailable: boolean;
  modelId: string | null;
  runtimeEnvironment: string | null;
  maxVerifyAlarmBodyBytes: number | null;
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("challenge");
  const [cases, setCases] = useState<CaseIndexItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [caseData, setCaseData] = useState<CaseDetail | null>(null);
  const [loadingCase, setLoadingCase] = useState<boolean>(false);
  const [modelId, setModelId] = useState<ModelId>("corcue_hybrid_rf_v1_2_0");

  const [liveResponse, setLiveResponse] = useState<VerificationResponse | null>(null);
  const [liveLoading, setLiveLoading] = useState<boolean>(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [backendHealth, setBackendHealth] = useState<BackendHealth>({
    checked: false,
    online: false,
    rawAvailable: false,
    recordedCaseAvailable: false,
    modelId: null,
    runtimeEnvironment: null,
    maxVerifyAlarmBodyBytes: null,
  });

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [alarmFilter, setAlarmFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const [labData, setLabData] = useState<EvidenceLabData | null>(null);
  const [loadingLab, setLoadingLab] = useState<boolean>(true);
  const [showPassport, setShowPassport] = useState<boolean>(false);
  const [challengePassportAudit, setChallengePassportAudit] = useState<ChallengeAuditMeta | null>(null);
  const [showUpload, setShowUpload] = useState<boolean>(false);
  const [uploadBanner, setUploadBanner] = useState<string | null>(null);

  const selectedIdRef = useRef<string | null>(null);
  const liveAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (import.meta.env.VITE_STATIC_DEMO === "true") {
      setBackendHealth({
        checked: true,
        online: false,
        rawAvailable: false,
        recordedCaseAvailable: false,
        modelId: null,
        runtimeEnvironment: "static-demo",
        maxVerifyAlarmBodyBytes: null,
      });
      return;
    }
    fetch(`${API_BASE_URL}/api/v1/health`)
      .then(async (r) => {
        const ct = r.headers.get("content-type") ?? "";
        if (!r.ok || !ct.includes("application/json")) {
          throw new Error("Offline");
        }
        return r.json();
      })
      .then((h) =>
        setBackendHealth({
          checked: true,
          online: true,
          rawAvailable: Boolean(h.raw_physionet_dir_available),
          recordedCaseAvailable: Boolean(h.recorded_case_inference_available ?? h.raw_physionet_dir_available),
          modelId: h.model_id ?? null,
          runtimeEnvironment: typeof h.runtime_environment === "string" ? h.runtime_environment : null,
          maxVerifyAlarmBodyBytes: typeof h.max_verify_alarm_body_bytes === "number" ? h.max_verify_alarm_body_bytes : null,
        })
      )
      .catch(() =>
        setBackendHealth({
          checked: true,
          online: false,
          rawAvailable: false,
          recordedCaseAvailable: false,
          modelId: null,
          runtimeEnvironment: null,
          maxVerifyAlarmBodyBytes: null,
        })
      );
  }, []);

  useEffect(() => {
    fetch("/data/cases_index.json")
      .then((r) => r.json())
      .then((items: CaseIndexItem[]) => {
        setCases(items);
        if (items.length > 0) {
          const preferred = items.find((i) => i.record_id === "v579l") ?? items[0];
          setSelectedId(preferred.record_id);
        }
      })
      .catch(() => setCases([]));
  }, []);

  // Async-safe case loading with AbortController + stale record clearance
  useEffect(() => {
    selectedIdRef.current = selectedId;

    // Abort any in-flight live FastAPI verification from previous record
    if (liveAbortRef.current) {
      liveAbortRef.current.abort();
      liveAbortRef.current = null;
    }

    setCaseData(null);
    setLiveResponse(null);
    setLiveLoading(false);
    setLiveError(null);

    if (!selectedId) return;

    const controller = new AbortController();
    const requestedId = selectedId;
    setLoadingCase(true);

    fetch(`/data/cases/${requestedId}.json`, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((detail: CaseDetail) => {
        if (controller.signal.aborted || selectedIdRef.current !== requestedId) return;
        if (detail.record_id !== requestedId) return;
        setCaseData(detail);
        if (!detail.responses[modelId]) {
          setModelId("corcue_hybrid_rf_v1_2_0");
        }
        setLoadingCase(false);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (selectedIdRef.current === requestedId) {
          setLoadingCase(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [selectedId]);

  useEffect(() => {
    setLoadingLab(true);
    fetch("/data/evidence_lab.json")
      .then(async (r) => {
        const ct = r.headers.get("content-type") ?? "";
        if (!r.ok || !ct.includes("application/json")) {
          throw new Error("Fallback to dev artifacts");
        }
        return r.json();
      })
      .then((d: EvidenceLabData) => {
        setLabData(d);
        setLoadingLab(false);
      })
      .catch(() => {
        fetch("/api/evidence-lab")
          .then((r) => r.json())
          .then((d: EvidenceLabData) => {
            setLabData(d);
            setLoadingLab(false);
          })
          .catch(() => setLoadingLab(false));
      });
  }, [activeTab]);

  const effectiveModelId: ModelId =
    caseData && caseData.responses[modelId] ? modelId : "corcue_hybrid_rf_v1_2_0";
  const cachedResponse: VerificationResponse | null =
    caseData?.responses[effectiveModelId] ?? caseData?.responses.corcue_hybrid_rf_v1_2_0 ?? null;
  const activeResponse: VerificationResponse | null =
    liveResponse && caseData && liveResponse.record_id === caseData.record_id ? liveResponse : cachedResponse;

  // Full 300s (75,000-sample) recorded-case verification with AbortController & record_id validation
  const handleVerifyLive = async () => {
    if (!caseData) return;
    const requestedId = caseData.record_id;
    if (liveAbortRef.current) {
      liveAbortRef.current.abort();
    }
    const controller = new AbortController();
    liveAbortRef.current = controller;

    setLiveLoading(true);
    setLiveError(null);
    try {
      const resp = await fetch(`${API_BASE_URL}/api/v1/verify-recorded-case`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ record_id: requestedId }),
      });
      if (!resp.ok) {
        let detail = `HTTP ${resp.status}`;
        try {
          const errJson = await resp.json();
          if (errJson?.detail) detail = String(errJson.detail);
        } catch {
          // ignore parse error
        }
        throw new Error(detail);
      }
      const data: VerificationResponse = await resp.json();
      if (controller.signal.aborted || selectedIdRef.current !== requestedId) {
        return;
      }
      if (data.record_id !== requestedId) {
        throw new Error(`Response record_id mismatch (${data.record_id} != ${requestedId}).`);
      }
      setLiveResponse(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (selectedIdRef.current !== requestedId) return;
      setLiveError(
        err instanceof Error
          ? `Live full-record API unavailable (${err.message}). Showing cached 75,000-sample replay.`
          : "Live full-record API unavailable. Showing cached replay."
      );
    } finally {
      if (selectedIdRef.current === requestedId) {
        setLiveLoading(false);
      }
    }
  };

  const handleInspectCaseFromLab = (recordId: string) => {
    setSearchQuery("");
    setAlarmFilter("ALL");
    setStatusFilter("ALL");
    setModelId("corcue_hybrid_rf_v1_2_0");
    setSelectedId(recordId);
    setActiveTab("workspace");
  };

  const handleExportChallengePassport = (recordId: string, audit: ChallengeAuditMeta) => {
    setChallengePassportAudit(audit);
    if (selectedId !== recordId) {
      setSelectedId(recordId);
    }
    setShowPassport(true);
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-group">
          <CorcueLogo variant="light" height={28} />
          <span className="brand-subtitle">Beyond the beep.</span>
        </div>

        <nav className="mode-tabs" aria-label="Primary sections">
          <button
            type="button"
            className={`mode-tab ${activeTab === "challenge" ? "active" : ""}`}
            onClick={() => setActiveTab("challenge")}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
            </svg>
            <span>Guided Demo</span>
          </button>
          <button
            type="button"
            className={`mode-tab ${activeTab === "workspace" ? "active" : ""}`}
            onClick={() => setActiveTab("workspace")}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <line x1="9" y1="4" x2="9" y2="20" />
            </svg>
            <span>Investigation Workspace</span>
          </button>
          <button
            type="button"
            className={`mode-tab ${activeTab === "evidence" ? "active" : ""}`}
            onClick={() => setActiveTab("evidence")}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="20" x2="18" y2="10" />
              <line x1="12" y1="20" x2="12" y2="4" />
              <line x1="6" y1="20" x2="6" y2="14" />
            </svg>
            <span>Evidence Lab</span>
          </button>
        </nav>

        <div className="top-meta-group">
          <span className="prototype-pill">Research Prototype &middot; Not Clinically Validated</span>
        </div>
      </header>

      <SafetyBanner />

      {activeTab === "workspace" ? (
        <div className="workspace-grid">
          <CaseQueue
            cases={cases}
            selectedId={selectedId}
            onSelect={setSelectedId}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            alarmFilter={alarmFilter}
            onAlarmFilterChange={setAlarmFilter}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            modelId={effectiveModelId}
            onOpenUpload={() => setShowUpload(true)}
          />
          <WaveformViewer caseData={caseData} activeResponse={activeResponse} loading={loadingCase} />
          <EvidenceInspector
            caseData={caseData}
            activeResponse={activeResponse}
            modelId={effectiveModelId}
            onModelChange={(m) => {
              setLiveResponse(null);
              setLiveError(null);
              setModelId(m);
            }}
            liveMode={liveResponse !== null && caseData !== null && liveResponse.record_id === caseData.record_id}
            liveLoading={liveLoading}
            liveError={liveError}
            backendHealth={backendHealth}
            onVerifyLive={handleVerifyLive}
            onUseCached={() => {
              setLiveResponse(null);
              setLiveError(null);
              setUploadBanner(null);
            }}
            onOpenPassport={() => setShowPassport(true)}
          />
        </div>
      ) : activeTab === "challenge" ? (
        <ChallengeCorcueView
          labData={labData}
          apiOnline={backendHealth.online && backendHealth.recordedCaseAvailable}
          apiBaseUrl={API_BASE_URL}
          onJumpToWorkspace={handleInspectCaseFromLab}
          onJumpToEvidenceLab={() => setActiveTab("evidence")}
          onExportChallengePassport={handleExportChallengePassport}
        />
      ) : (
        <EvidenceLab
          data={labData}
          loading={loadingLab}
          onInspectCase={handleInspectCaseFromLab}
          onOpenChallenge={() => setActiveTab("challenge")}
        />
      )}

      {uploadBanner && (
        <div className="upload-toast no-print">
          <span>{uploadBanner}</span>
          <button type="button" className="tool-btn" onClick={() => setUploadBanner(null)}>
            Dismiss
          </button>
        </div>
      )}

      {showPassport && caseData && activeResponse && (
        <EvidencePassportModal
          caseData={caseData}
          response={activeResponse}
          liveMode={liveResponse !== null && liveResponse.record_id === caseData.record_id}
          challengeAudit={challengePassportAudit}
          onClose={() => {
            setShowPassport(false);
            setChallengePassportAudit(null);
          }}
        />
      )}

      {showUpload && (
        <CustomUploadModal
          liveAvailable={backendHealth.online}
          apiBaseUrl={API_BASE_URL}
          runtimeEnvironment={backendHealth.runtimeEnvironment}
          maxBodyBytes={backendHealth.maxVerifyAlarmBodyBytes}
          onResult={(resp, fname) => {
            setLiveResponse(resp);
            setUploadBanner(`Verified custom de-identified file '${fname}' via live 300s FastAPI -> ${resp.status}`);
          }}
          onClose={() => setShowUpload(false)}
        />
      )}
    </div>
  );
}

export default App;
