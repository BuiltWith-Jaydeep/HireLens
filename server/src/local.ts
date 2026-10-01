// Local entry: `bun run dev`. On Vercel the app is served by api/index.ts instead.
import { createApp } from "./app.js";
import { config } from "./config.js";

createApp().listen(config.port, () => {
  console.log(`HireLens API listening on http://localhost:${config.port}/api`);
});
