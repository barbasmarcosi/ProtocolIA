// Runtime validation is authoritative; the compiler calls this at the IR boundary.
export function publicationUiManifest(ir: unknown, api?: unknown): { routes: Record<string, string> } | null;
export function publicationPagePaths(plan: { routes: Record<string, string> } | null): string[];
