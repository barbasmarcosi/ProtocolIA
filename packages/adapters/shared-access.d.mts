export declare const ACCESS_LEVELS: Readonly<{read:1;write:2;admin:3}>;
export declare const TREE_DEPTH: 32;
export declare function levelFunction(entity: string): string;
export declare function sharedAccessModel(ir: unknown): {roots: Map<string, unknown>; vias: Map<string, unknown>; grants: Map<string, unknown>; rootOf: Map<string, string>};
export declare function sharedAccessSchema(ir: unknown): string[];
export declare function sharedAccessPlan(ir: unknown, name: string): unknown;
export declare function sharedAccessPlans(ir: unknown): Map<string, unknown>;
export declare function cascadeReferences(ir: unknown): Set<string>;
export declare function hierarchyReferences(ir: unknown): Set<string>;
