export declare const EXTENSION_TARGETS: readonly string[];
export declare function extensionSignature(ext: {name:string;version:string;input:unknown[];output:unknown[]}): string;
export declare function pascal(name: string): string;
export declare function implementationPath(name: string, target: string): string;
export declare function computeOperations(ir: unknown): any[];
export declare function assertComputeOperation(op: unknown): any;
export declare function resolveExtensions(project: string, ir: unknown, target: string): {name:string;version:string;signature:string;file:string}[];
