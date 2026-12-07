import { useEffect, useRef, useState } from "react";
import type { CaseDetail, CaseIndexItem, EvidenceLabData, ModelId, VerificationResponse } from "./types/contract";
import { CorcueLogo } from "./components/ui/CorcueLogo";
import { CaseQueue } from "./components/workspace/CaseQueue";
import { WaveformViewer } from "./components/workspace/WaveformViewer";
import { EvidenceInspector } from "./components/workspace/EvidenceInspector";
import { EvidencePassportModal, type ChallengeAuditMeta } from "./components/workspace/EvidencePassportModal";
import { CustomUploadModal } from "./components/workspace/CustomUploadModal";
import { EvidenceLab, type LabTab } from "./components/evidence/EvidenceLab";
import { ChallengeCorcueView } from "./components/challenge/ChallengeCorcueView";

type ActiveTab = "challenge" | "workspace" | "evidence" | "methodology";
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
  const [labInitialTab, setLabInitialTab] = useState<LabTab>("holdout");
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

  // Header context metadata synced from active view
  const [demoEpisodeContext, setDemoEpisodeContext] = useState<{
    recordId: string;
    alarmType: string;
    stage: number;
    liveMode: boolean;
  }>({
    recordId: "v579l",
    alarmType: "Ventricular Tachycardia",
    stage: 1,
    liveMode: false,
  });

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

  useEffect(() => {
    selectedIdRef.current = selectedId;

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
          // ignore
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

  const openSection = (tab: ActiveTab) => {
    if (tab === "methodology") {
      setLabInitialTab("repro");
      setActiveTab("methodology");
    } else if (tab === "evidence") {
      setLabInitialTab("holdout");
      setActiveTab("evidence");
    } else {
      setActiveTab(tab);
    }
  };

  const workspaceTitle =
    activeTab === "challenge"
      ? "Guided Clinical Demo"
      : activeTab === "workspace"
        ? "Investigation Workspace"
        : activeTab === "methodology"
          ? "Methodology & Reproducibility"
          : "Evidence Lab";

  const activeEpisodeLabel =
    activeTab === "challenge"
      ? `${demoEpisodeContext.recordId} · ${demoEpisodeContext.alarmType} · Stage ${demoEpisodeContext.stage} of 4`
      : activeTab === "workspace" && caseData
        ? `${caseData.record_id} · ${caseData.alarm_type.replace(/_/g, " ")} · 250 Hz`
        : "PhysioNet 2015 Holdout (n=375) · VTaC v1.1 (n=482)";

  const isLiveWorkspace = liveResponse !== null && caseData !== null && liveResponse.record_id === caseData.record_id;
  const runtimeStatusLabel =
    activeTab === "challenge"
      ? demoEpisodeContext.liveMode
        ? "Live CPU Calculation (Recorded)"
        : backendHealth.online && backendHealth.recordedCaseAvailable
          ? "Precomputed Replay · Live CPU Ready"
          : "Precomputed Replay (Static)"
      : isLiveWorkspace
        ? "Live CPU Calculation (300s)"
        : backendHealth.online && backendHealth.recordedCaseAvailable
          ? "Precomputed Replay · API Ready"
          : "Precomputed Replay";

  return (
    <div className="app-shell clinic-layout">
      {/* Compact Clinical Left Navigation Sidebar (196px desktop / collapsed bar on mobile) */}
      <aside className="clinic-sidebar" aria-label="Primary application navigation">
        <div className="sidebar-brand">
          <div className="brand-mark">
            <CorcueLogo variant="light" height={28} />
          </div>
          <div className="sidebar-brand-tag">Secondary Alarm Review</div>
        </div>

        <nav className="sidebar-nav" role="navigation" aria-label="Clinical workspaces">
          <button
            type="button"
            className={`mode-tab sidebar-nav-btn ${activeTab === "challenge" ? "active" : ""}`}
            onClick={() => openSection("challenge")}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
            </svg>
            <span>Guided Demo</span>
          </button>

          <button
            type="button"
            className={`mode-tab sidebar-nav-btn ${activeTab === "workspace" ? "active" : ""}`}
            onClick={() => openSection("workspace")}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <line x1="9" y1="4" x2="9" y2="20" />
            </svg>
            <span>Investigation Workspace</span>
          </button>

          <button
            type="button"
            className={`mode-tab sidebar-nav-btn ${activeTab === "evidence" ? "active" : ""}`}
            onClick={() => openSection("evidence")}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="20" x2="18" y2="10" />
              <line x1="12" y1="20" x2="12" y2="4" />
              <line x1="6" y1="20" x2="6" y2="14" />
            </svg>
            <span>Evidence Lab</span>
          </button>

          <button
            type="button"
            className={`mode-tab sidebar-nav-btn ${activeTab === "methodology" ? "active" : ""}`}
            onClick={() => openSection("methodology")}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="8" y1="13" x2="16" y2="13" />
              <line x1="8" y1="17" x2="13" y2="17" />
            </svg>
            <span>Methodology</span>
          </button>
        </nav>

        <div className="sidebar-section-sep" />

        <div className="sidebar-tools">
          <div className="sidebar-tools-label">Audit Utilities</div>
          <button
            type="button"
            className="sidebar-util-btn"
            disabled={!caseData || !activeResponse}
            onClick={() => {
              setChallengePassportAudit(null);
              setShowPassport(true);
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            <span>Export Audit Passport</span>
          </button>

          <button type="button" className="sidebar-util-btn" onClick={() => setShowUpload(true)}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            <span>Inspect Local JSON</span>
          </button>
        </div>

        <div className="sidebar-disclosure" role="note">
          <strong>Research Prototype</strong>
          <p>
            Not clinically validated. Never suppresses, mutes, or overrides bedside alarms. Retrospective pre-alarm
            signals only (&le;300.0s).
          </p>
        </div>
      </aside>

      {/* Main Clinical Content Pane */}
      <div className="clinic-main">
        {/* Slim Contextual Header (58px) */}
        <header className="clinic-header">
          <div className="clinic-header-left">
            <h1 className="clinic-header-title">{workspaceTitle}</h1>
            <span className="clinic-header-context">{activeEpisodeLabel}</span>
          </div>

          <div className="clinic-header-right">
            <span className="header-runtime-pill">{runtimeStatusLabel}</span>
            <span className="header-safety-pill" title="Signal discordance never establishes that an alarm is false">
              Alarms remain active
            </span>
            {activeTab !== "challenge" && (
              <button type="button" className="header-demo-btn" onClick={() => openSection("challenge")}>
                4-Stage Demo
              </button>
            )}
          </div>
        </header>

        <div className="clinic-body">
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
                liveMode={isLiveWorkspace}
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
              onContextChange={setDemoEpisodeContext}
              onJumpToWorkspace={handleInspectCaseFromLab}
              onJumpToEvidenceLab={() => openSection("evidence")}
              onExportChallengePassport={handleExportChallengePassport}
            />
          ) : (
            <EvidenceLab
              data={labData}
              loading={loadingLab}
              initialTab={labInitialTab}
              onInspectCase={handleInspectCaseFromLab}
              onOpenChallenge={() => openSection("challenge")}
            />
          )}
        </div>
      </div>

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
          liveMode={isLiveWorkspace}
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
            setActiveTab("workspace");
            setUploadBanner(`Verified custom de-identified file '${fname}' via live 300s FastAPI -> ${resp.status}`);
          }}
          onClose={() => setShowUpload(false)}
        />
      )}
    </div>
  );
}

export default App;
