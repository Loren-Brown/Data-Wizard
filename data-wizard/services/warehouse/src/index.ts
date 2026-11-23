import { startService } from "@data-wizard/service-common";
import { createApp } from "./app";
import { loadConfig } from "./config";

const config = loadConfig();
startService(createApp(config), "warehouse", config.PORT);
