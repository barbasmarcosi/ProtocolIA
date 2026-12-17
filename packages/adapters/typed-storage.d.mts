import type {IrEntity,IrField,IrOperation} from "@protocolia/domain/ir";
export function serverIdentity(e:IrEntity|undefined): IrField|undefined;
export function supportedPublicIdentity(e:IrEntity): boolean;
export function assertTypedStorage(ir:{entities:IrEntity[];operations:IrOperation[]}): void;
export function typedColumnSql(f:IrField): string|undefined;
export function defaultSql(f:IrField): string;
export function integerPathParameters(ir:{entities:IrEntity[]},op:IrOperation): string[];
export function typedStorageSnake(s:string): string;
