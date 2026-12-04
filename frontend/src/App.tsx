import { useEffect, useState } from "react";
import type { CaseDetail, CaseIndexItem, EvidenceLabData, ModelId } from "./types/contract";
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

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [alarmFilter, setAlarmFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const [labData, setLabData] = useState<EvidenceLabData | null>(null);
  const [loadingLab, setLoadingLab] = useState<boolean>(true);

  // Load exported recorded dev case index
  useEffect(() => {
    fetch("/data/cases_index.json")
      .then((r) => r.json())
      .then((items: CaseIndexItem[]) => {
        setCases(items);
        if (items.length > 0) {
          // Prefer a rich multi-channel example like v254s if present
          const preferred = items.find((i) => i.record_id === "v254s") ?? items[0];
          setSelectedId(preferred.record_id);
        }
      })
      .catch(() => setCases([]));
  }, []);

  // Load selected case waveforms + VerificationResponse
  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    setLoadingCase(true);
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

  // Load live read-only artifacts via Vite middleware with static fallback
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
          <WaveformViewer caseData={caseData} loading={loadingCase} />
          <EvidenceInspector caseData={caseData} modelId={modelId} onModelChange={setModelId} />
        </div>
      ) : (
        <EvidenceLab data={labData} loading={loadingLab} />
      )}
    </div>
  );
}

export default App;
