// Vercel entry point: Vercel detects `src/app.ts` and serves the exported
// Express app as a function. Local listening lives in `local.ts`.
import { createApp } from "./create-app";

const app = createApp();

export = app;
