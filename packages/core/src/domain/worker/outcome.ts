export interface WorkerErrorInfo {
  message: string;
  code?: string | number;
  retryable?: boolean;
  details?: unknown;
  at: string;
}

export type WorkerVerificationState = "pending" | "passed" | "failed" | "inconclusive";

export interface WorkerVerification {
  state: WorkerVerificationState;
  evidence?: string;
  updatedAt: string;
}

export interface WorkerResultInfo {
  stopReason?: string;
  text?: string;
  completedAt: string;
  verification?: WorkerVerification;
}

export interface WorkerArtifactRef {
  type: "file" | "diff" | "artifact" | "terminal" | "other";
  path?: string;
  label?: string;
  metadata?: unknown;
}

export interface WorkerUsageSummary {
  contextTokens?: number;
  contextWindow?: number;
  inputTokens?: number;
  outputTokens?: number;
  cachedReadTokens?: number;
  totalTokens?: number;
  cumulative?: boolean;
  costAmount?: number;
  costCurrency?: string;
  source?: string;
  updatedAt: string;
}
