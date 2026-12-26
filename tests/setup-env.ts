// Fake values so `getEnv()` passes in tests. No test reads `.env`.
process.env.NODE_ENV = "test";
process.env.RIOT_API_KEY = "test-riot-key";
process.env.INTERNAL_API_TOKEN = "test-internal-token-0123456789abcdef";
process.env.OWNER_DISCORD_ID = "100000000000000001";
// CONNECTION_STRING is set by global-setup.ts (URI of the in-memory server).
