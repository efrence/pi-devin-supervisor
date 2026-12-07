import { RuntimeRegistry } from "../../domain/runtime/types.js";
import { DevinRuntime } from "./devin-runtime.js";

export * from "./devin-runtime.js";

export function createDefaultRuntimeRegistry(defaultRuntime: "devin" = "devin"): RuntimeRegistry {
  return new RuntimeRegistry([new DevinRuntime()], defaultRuntime);
}
