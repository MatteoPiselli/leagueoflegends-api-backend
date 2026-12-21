import { MongoMemoryServer } from "mongodb-memory-server";

declare global {
  var __MONGO_SERVER__: MongoMemoryServer | undefined;
}

// One in-memory MongoDB for the whole run; each test file uses its own
// database (see helpers/mongo.ts). Workers inherit the variables set here.
// Pinned so the CI cache key (ci.yml) matches the downloaded binary.
export const MONGOD_VERSION = "8.2.6";

export default async function globalSetup() {
  const server = await MongoMemoryServer.create({ binary: { version: MONGOD_VERSION } });
  globalThis.__MONGO_SERVER__ = server;
  process.env.MONGO_TEST_URI = server.getUri();
  process.env.CONNECTION_STRING = server.getUri();
}
