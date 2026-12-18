export interface CapabilityDiagnostic { operation?: string; entity?: string; message: string }
export interface CapabilityResult { target: string; ok: boolean; diagnostics: CapabilityDiagnostic[] }
export function checkTarget(target: string, ir: unknown, openapi: unknown): CapabilityResult;
export function analyzeTarget(target: string, ir: unknown, openapi: unknown, options?: { limit?: number }): {
  target: string; partial: boolean; refused: CapabilityDiagnostic[]; blockedBy?: string; remainingOperations: string[] | null };
