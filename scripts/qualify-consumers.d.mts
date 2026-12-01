export function consumerEnvironment(parent: Record<string, string | undefined>, directory: string): Record<string, string>;
export function bindArchiveLock(input: Record<string, unknown>, manifest: Record<string, unknown>, archive: Uint8Array): { packages: Record<string, { version: string; integrity: string }> };
export function qualifyConsumers(root: string, parent?: Record<string, string | undefined>): Promise<{ consumers: string[]; auditVulnerabilities: number }>;
