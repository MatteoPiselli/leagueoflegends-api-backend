// Local server only (`yarn dev`). Named `local.ts` so Vercel never picks it
// as an entry point instead of `app.ts`.
import { getEnv } from "./config/env";
import { createApp } from "./create-app";

const { PORT } = getEnv();

createApp().listen(PORT, () => {
  console.log(`API listening on http://localhost:${PORT}`);
});
