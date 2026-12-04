export type PermittedStatus =
  | "Corroborating evidence"
  | "Discordant evidence — manual review"
  | "Insufficient evidence — manual review";

export type AlarmCategory =
  | "Asystole"
  | "Bradycardia"
  | "Tachycardia"
  | "Ventricular_Tachycardia"
  | "Ventricular_Flutter_Fib";

export type ModelId = "corcue_hybrid_rf_v1_2_0" | "baseline_1_rule" | "baseline_4_rf_cv";

export interface ChannelAssessment {
  channel_name: string;
  present: boolean;
  unit: string | null;
  sqi_10s: number | null;
  sqi_30s: number | null;
  rate_10s_bpm: number | null;
  rate_30s_bpm: number | null;
  rate_60s_bpm: number | null;
  max_pause_10s_sec: number | null;
  flatline_frac_10s: number | null;
  clipping_frac_10s: number | null;
  abp_systolic_10s_mmhg: number | null;
  abp_pulse_pressure_10s_mmhg: number | null;
}

export interface PhysiologicalEvidenceSummary {
  ecg_lead_count: number;
  usable_pulsatile_10s_count: number;
  best_pulsatile_source: string | null;
  ecg_pulsatile_rate_diff_10s_bpm: number | null;
  ecg_rate_delta_10v60_bpm: number | null;
  best_ecg_min_5beat_30s_bpm: number | null;
  best_ecg_max_17beat_30s_bpm: number | null;
  best_ecg_max_pause_10s_sec: number | null;
  best_ecg_vf_spectral_ratio_10s: number | null;
  abp_pp_ratio_10v60: number | null;
}

export interface ModelProvenance {
  model_id: string;
  protocol_version: string;
  feature_schema_version: string;
  samples_used: number;
  duration_used_sec: number;
  pre_alarm_boundary_enforced: boolean;
  calibrated_threshold: number | null;
}

export interface VerificationResponse {
  record_id: string;
  alarm_type: AlarmCategory;
  status: PermittedStatus;
  corroboration_score: number | null;
  channel_assessments: ChannelAssessment[];
  physiological_evidence: PhysiologicalEvidenceSummary;
  rationale: string[];
  provenance: ModelProvenance;
  safety_notice: string;
  processing_warnings: string[];
}

export interface CaseIndexItem {
  record_id: string;
  alarm_type: AlarmCategory;
  split: string;
  demo_category: string | null;
  status_final: PermittedStatus;
  final_score: number | null;
  status_b1: PermittedStatus;
  status_rf: PermittedStatus;
  rf_score: number | null;
  channels: string[];
  pleth_present: boolean;
  abp_present: boolean;
  best_ecg_sqi_10s: number | null;
  best_pulsatile_sqi_10s: number | null;
  historical_label: number;
}

export interface WaveformChannel {
  name: string;
  unit: string;
  role: "ECG" | "PLETH" | "ABP" | "RESP";
  nan_samples: number;
  total_samples: number;
  markers_sec: number[];
  samples: Array<number | null>;
}

export interface CaseDetail {
  record_id: string;
  is_recorded_case: boolean;
  split: string;
  replay_scope: string;
  dataset_attribution?: string;
  demo_category: string | null;
  alarm_type: AlarmCategory;
  alarm_trigger_sec: number;
  ec13_onset_window_sec: [number, number];
  window_start_sec: number;
  window_end_sec: number;
  fs: number;
  channels: WaveformChannel[];
  responses: Partial<Record<ModelId, VerificationResponse>>;
  historical_adjudication: {
    label: number;
    label_text: string;
  };
}

export interface BaselineMetricsBlock {
  records: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  sensitivity: number;
  specificity: number;
  challenge_2015_score: number;
}

export interface EvidenceLabData {
  protocol: {
    protocol_version: string;
    frozen_at_utc: string;
    dataset: {
      name: string;
      version: string;
      doi: string;
      url: string;
      license: string;
      total_public_records: number;
      sampling_rate_hz: number;
    };
    pre_alarm_boundary: {
      max_duration_seconds: number;
      max_samples_at_250hz: number;
      alarm_trigger_time_sec: number;
      ansi_aami_ec13_onset_window_sec: [number, number];
      post_alarm_data_prohibited: boolean;
    };
    splits: {
      development: {
        name: string;
        record_suffix: string;
        record_count: number;
        true_alarms: number;
        false_alarms: number;
        manifest_path: string;
        manifest_sha256: string;
      };
      locked_holdout: {
        name: string;
        record_suffix: string;
        record_count: number;
        true_alarms: number;
        false_alarms: number;
        manifest_path: string;
        manifest_sha256: string;
        locked: boolean;
        prohibited_uses: string[];
      };
    };
    patient_grouping_limitations: string;
    safety_mandate: {
      never_suppress_dismiss_or_override_alarms: boolean;
      permitted_output_states: PermittedStatus[];
    };
  } | null;
  dataset_audit: {
    total_alarms_rows: number;
    unique_record_ids: number;
    loaded_ok_count: number;
    load_error_count: number;
    alarm_type_counts: Record<string, number>;
    channel_counts: Record<string, number>;
    has_pleth_count: number;
    has_abp_count: number;
    has_both_pleth_abp: number;
    has_neither_pleth_nor_abp: number;
    has_nan_count: number;
    records_with_zero_var_channel: number;
  } | null;
  dev_baselines: {
    split: string;
    feature_schema_version: string;
    feature_extraction_elapsed_sec: number;
    model_cv_elapsed_sec: number;
    missing_and_failures: {
      pleth_missing_records: number;
      abp_missing_records: number;
      both_pulsatile_missing_records: number;
      usable_pulsatile_10s_zero_records: number;
      processing_failures: number;
    };
    baseline_0_all_genuine: BaselineMetricsBlock;
    baseline_1_deterministic_rule: {
      overall: BaselineMetricsBlock;
      state_distribution: Record<string, number>;
      by_alarm_type: Record<
        string,
        BaselineMetricsBlock & {
          states: Record<string, number>;
        }
      >;
    };
    baseline_2_logistic_regression_5fold_cv: {
      at_threshold_0_50: BaselineMetricsBlock;
      at_nested_cv_target_99_retention: BaselineMetricsBlock;
      nested_fold_thresholds: number[];
    };
    baseline_3_hist_gradient_boosting_5fold_cv: {
      at_threshold_0_50: BaselineMetricsBlock;
      at_nested_cv_target_99_retention: BaselineMetricsBlock;
      nested_fold_thresholds: number[];
    };
    baseline_4_random_forest_5fold_cv: {
      at_threshold_0_50: BaselineMetricsBlock;
      at_nested_cv_target_99_retention: BaselineMetricsBlock;
      nested_fold_thresholds: number[];
    };
    disclaimer: string;
  } | null;
  phase2_dev_experiments?: {
    candidates: Record<
      string,
      {
        overall: BaselineMetricsBlock & {
          ppv?: number;
          npv?: number;
          auroc?: number;
          brier_score?: number;
          abstention_count?: number;
          abstention_rate?: number;
          coverage_rate?: number;
        };
        median_threshold: number;
        state_counts: Record<string, number>;
      }
    >;
    ablation_ecg_only_vs_multisignal: Record<
      string,
      | {
          overall: BaselineMetricsBlock & {
            ppv?: number;
            npv?: number;
            auroc?: number;
            brier_score?: number;
          };
        }
      | (BaselineMetricsBlock & {
          ppv?: number;
          npv?: number;
          auroc?: number;
          brier_score?: number;
        })
    >;
  } | null;
  holdout_results: {
    evaluation_status: string;
    split: string;
    episodes_evaluated: number;
    processing_failures: number;
    pre_alarm_boundary_seconds: number;
    max_samples_verified: number;
    latency_ms_per_episode: {
      feature_extraction_mean_ms: number;
      feature_extraction_p95_ms: number;
      model_batch_predict_total_ms: number;
    };
    model_metadata: {
      model_id: string;
      frozen_threshold: number;
      pipeline_sha256: string;
    };
    final_model_holdout: BaselineMetricsBlock & {
      episodes: number;
      true_alarms: number;
      false_alarms: number;
      ppv: number;
      npv: number;
      false_alarms_flagged_per_100: number;
      genuine_alarms_missed_per_100: number;
      auroc: number;
      brier_score: number;
      abstention_count: number;
      abstention_rate: number;
      coverage_rate: number;
      ci_95_episode_level: Record<string, [number, number]>;
      selective_classification_covered_only: {
        covered_episodes: number;
        excluded_abstentions: number;
        tp: number;
        fp: number;
        tn: number;
        fn: number;
        sensitivity: number;
        specificity: number;
      };
      state_distribution: Record<string, number>;
    };
    comparators_holdout: Record<
      string,
      BaselineMetricsBlock & {
        episodes: number;
        ppv: number;
        npv: number;
        auroc?: number;
        brier_score?: number;
      }
    >;
    per_alarm_type: Record<
      string,
      BaselineMetricsBlock & {
        episodes: number;
        true_alarms: number;
        false_alarms: number;
        auroc: number;
        brier_score: number;
        abstention_count: number;
        abstention_rate: number;
        coverage_rate: number;
      }
    >;
    confidence_interval_note: string;
  } | null;
  failure_analysis?: {
    missed_genuine_alarms_fn: Array<{
      record_id: string;
      alarm_type: string;
      final_prob: number;
      final_status: string;
      best_ecg_sqi_10s: number | null;
      best_pulsatile_source: string | null;
      best_pulsatile_sqi_10s: number | null;
      best_ecg_rate_10s_bpm: number | null;
      best_pulsatile_rate_10s_bpm: number | null;
      final_rationale: string;
    }>;
  } | null;
  selected_demonstration_cases?: {
    note: string;
    examples: Array<{
      demo_category: string;
      record_id: string;
      alarm_type: string;
      historical_label: number;
      final_status: string;
      model_probability: number;
      abstained: boolean;
      rationale: string[];
    }>;
  } | null;
}
