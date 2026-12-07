export type RuntimeId = "devin";
export type CredentialKind =
  | "api_key"
  | "auth_token"
  | "bedrock"
  | "vertex"
  | "oauth_cached"
  | "devin_login";

export type DevinExecutableSource = "packaged" | "external";
export type DevinCredentialSource = "existing-login" | "managed-key" | "acp";
export type DevinModeIntent = "supervisor-controlled" | "explicit";
export type DevinClientServices = "minimal" | "scoped";
export type DevinNestedDelegation = "disabled" | "unverified";

/** User-facing worker launch options. `env` may carry secrets and is therefore
 * deliberately absent from WorkerLaunchMetadata and the journal. The interface
 * is a union-friendly superset; each runtime validates and rejects options it
 * does not support instead of silently dropping them. */
export interface WorkerLaunchOptions {
  runtime?: RuntimeId;
  command?: string;
  args?: string[];
  model?: string;
  mode?: string;
  envPassthrough?: string[];
  env?: Record<string, string | undefined>;
  settings?: Record<string, unknown>;
  isolateConfig?: boolean;
  additionalDirectories?: string[];

  /** Devin-specific runtime controls. */
  executableSource?: DevinExecutableSource;
  expectedVersion?: string;
  credentialSource?: DevinCredentialSource;
  modeIntent?: DevinModeIntent;
  clientServices?: DevinClientServices;
  nestedDelegation?: DevinNestedDelegation;
}

export interface WorkerLaunchMetadata {
  runtime: RuntimeId;
  command: string;
  args: string[];
  commandResolution: "explicit" | "package" | "path";
  model?: string;
  mode?: string;
  envPassthrough: string[];
  envKeys: string[];
  settingsKeys: string[];
  configDir?: string;
  settingsPath?: string;
  endpointHost?: string;
  credentialKinds: CredentialKind[];
  isolateConfig: boolean;
  additionalDirectories?: string[];

  /** Provider-specific non-secret facts. */
  executableSource?: DevinExecutableSource;
  expectedVersion?: string;
  credentialSource?: DevinCredentialSource;
  modeIntent?: DevinModeIntent;
  clientServices?: DevinClientServices;
  nestedDelegation?: DevinNestedDelegation;
  projectConfig?: {
    root?: string;
    configPath?: string;
    localConfigPath?: string;
    permissionRuleCounts?: { allow: number; deny: number; ask: number };
    importsDisabled?: boolean;
  };
}
