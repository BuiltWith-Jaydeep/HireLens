// Vercel function entry (Node runtime). Wired up at deployment (phases.md B19).
import { createApp } from "../src/app.js";
import { startMonitoring } from "../src/lib/monitoring.js";

startMonitoring();

export default createApp();
