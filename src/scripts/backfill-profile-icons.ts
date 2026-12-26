// One-off: `yarn build`, then `node --env-file=.env dist/scripts/backfill-profile-icons.js`.
// Gives the matches stored before 2026-12-23 the profile icon of their players.
import mongoose from "mongoose";
import { connectDb } from "../lib/db";
import { backfillProfileIcons } from "../modules/matches/backfill-icons";

// 48 calls per 2 minutes at most: half of the key's budget stays for the app.
const PAUSE_MS = 2_500;

async function main(): Promise<void> {
  await connectDb();
  try {
    const result = await backfillProfileIcons(PAUSE_MS, (line) => console.log(line));
    if (result.failed > 0) process.exitCode = 1;
    console.log(`Done: ${result.updated} updated, ${result.skipped} skipped, ${result.failed} failed, out of ${result.found}`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error: unknown) => {
  // The message only: an error object could carry the request.
  console.error("Backfill failed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
