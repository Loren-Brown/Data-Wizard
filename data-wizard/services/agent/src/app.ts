import { createServiceApp } from "@data-wizard/service-common";
import type { AgentConfig } from "./config";

export const createApp = (_config: AgentConfig) => createServiceApp("agent");
