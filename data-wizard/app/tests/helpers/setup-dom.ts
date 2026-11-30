/**
 * Test preload: registers happy-dom globals (window, document, ...) so React
 * components can render under `bun test`. Must load before Testing Library.
 */
import { GlobalRegistrator } from "@happy-dom/global-registrator";

GlobalRegistrator.register({ width: 1280, height: 800 });
