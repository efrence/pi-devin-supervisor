export type PendingRequestKind = "permission" | "elicitation";
export type PendingRequestState = "open" | "deciding" | "answered" | "cancelled" | "invalidated";

export interface PermissionOptionSummary {
  optionId: string;
  name: string;
  kind?: string;
}

export interface PendingWorkerRequest {
  requestId: string;
  workerId: string;
  runtimeId?: string;
  acpSessionId?: string;
  toolCallId?: string;
  kind: PendingRequestKind;
  state: PendingRequestState;
  summary: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
  authorityRevision?: string;
  options?: PermissionOptionSummary[];
  details: unknown;
  response?: unknown;
  decisionSource?: "supervisor" | "human" | "system";
  decisionIntentAt?: string;
  dispatchStatus?: "pending" | "sent" | "failed" | "uncertain";
  invalidationReason?: string;
  nested?: boolean;
}
