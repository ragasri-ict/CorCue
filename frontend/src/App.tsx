import { useEffect, useState } from "react";
import type { CaseDetail, CaseIndexItem, EvidenceLabData, ModelId, VerificationResponse } from "./types/contract";
import { SafetyBanner } from "./components/ui/SafetyBanner";
import { CaseQueue } from "./components/workspace/CaseQueue";
import { WaveformViewer } from "./components/workspace/WaveformViewer";
import { EvidenceInspector } from "./components/workspace/EvidenceInspector";
import { EvidenceLab } from "./components/evidence/EvidenceLab";

type ActiveTab = "workspace" | "evidence";

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("workspace");
  const [cases, setCases] = useState<CaseIndexItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [caseData, setCaseData] = useState<CaseDetail | null>(null);
  const [loadingCase, setLoadingCase] = useState<boolean>(false);
  const [modelId, setModelId] = useState<ModelId>("baseline_1_rule");

  const [liveResponse, setLiveResponse] = useState<VerificationResponse | null>(null);
  const [liveLoading, setLiveLoading] = useState<boolean>(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [alarmFilter, setAlarmFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const [labData, setLabData] = useState<EvidenceLabData | null>(null);
  const [loadingLab, setLoadingLab] = useState<boolean>(true);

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
    if (!selectedId) return;
    let cancelled = false;
    setLoadingCase(true);
    setLiveResponse(null);
    setLiveError(null);
    fetch(`/data/cases/${selectedId}.json`)
      .then((r) => r.json())
      .then((detail: CaseDetail) => {
        if (!cancelled) {
          setCaseData(detail);
          setLoadingCase(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingCase(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  useEffect(() => {
    setLoadingLab(true);
    fetch("/api/evidence-lab")
      .then((r) => {
        if (!r.ok) throw new Error("Fallback to static");
        return r.json();
      })
      .then((d: EvidenceLabData) => {
        setLabData(d);
        setLoadingLab(false);
      })
      .catch(() => {
        fetch("/data/evidence_lab.json")
          .then((r) => r.json())
          .then((d: EvidenceLabData) => {
            setLabData(d);
            setLoadingLab(false);
          })
          .catch(() => setLoadingLab(false));
      });
  }, [activeTab]);

  const activeResponse: VerificationResponse | null = liveResponse ?? (caseData ? caseData.responses[modelId] : null);

  const handleVerifyLive = async () => {
    if (!caseData) return;
    setLiveLoading(true);
    setLiveError(null);
    try {
      const resp = await fetch("/api/v1/verify-alarm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          record_id: caseData.record_id,
          alarm_type: caseData.alarm_type,
          sampling_rate_hz: caseData.fs,
          alarm_trigger_offset_sec: 300.0,
          channels: caseData.channels.map((ch) => ({
            name: ch.name,
            unit: ch.unit,
            samples: ch.samples,
          })),
        }),
      });
      if (!resp.ok) {
        const text = await resp.text();
        throw new Error(`API ${resp.status}: ${text}`);
      }
      const data: VerificationResponse = await resp.json();
      setLiveResponse(data);
    } catch (err) {
      setLiveError(
        err instanceof Error
          ? `Live FastAPI unavailable (${err.message}). Showing cached artifact replay.`
          : "Live FastAPI unavailable. Showing cached artifact replay."
      );
    } finally {
      setLiveLoading(false);
    }
  };

  const handleInspectCaseFromLab = (recordId: string) => {
    setSearchQuery("");
    setAlarmFilter("ALL");
    setStatusFilter("ALL");
    setSelectedId(recordId);
    setActiveTab("workspace");
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-group">
          <div className="brand-mark">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M1 8.5H4L5.6 4L7.6 12.5L9.6 6.5L11 8.5H15"
                stroke="#2EE59D"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>CORCUE</span>
          </div>
          <span className="brand-subtitle">Secondary ICU Alarm Evidence Verification</span>
        </div>

        <nav className="mode-tabs" aria-label="Primary sections">
          <button
            type="button"
            className={`mode-tab ${activeTab === "workspace" ? "active" : ""}`}
            onClick={() => setActiveTab("workspace")}
          >
            Investigation Workspace
          </button>
          <button
            type="button"
            className={`mode-tab ${activeTab === "evidence" ? "active" : ""}`}
            onClick={() => setActiveTab("evidence")}
          >
            Evidence Lab
          </button>
        </nav>

        <div className="top-meta-group">
          <span className="prototype-pill">RESEARCH PROTOTYPE &middot; NOT FOR CLINICAL USE</span>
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
            modelId={modelId}
          />
          <WaveformViewer caseData={caseData} activeResponse={activeResponse} loading={loadingCase} />
          <EvidenceInspector
            caseData={caseData}
            activeResponse={activeResponse}
            modelId={modelId}
            onModelChange={(m) => {
              setLiveResponse(null);
              setModelId(m);
            }}
            liveMode={liveResponse !== null}
            liveLoading={liveLoading}
            liveError={liveError}
            onVerifyLive={handleVerifyLive}
            onUseCached={() => {
              setLiveResponse(null);
              setLiveError(null);
            }}
          />
        </div>
      ) : (
        <EvidenceLab data={labData} loading={loadingLab} onInspectCase={handleInspectCaseFromLab} />
      )}
    </div>
  );
}

export default App;
