import { randomUUID } from "node:crypto";
import mongoose from "mongoose";

/**
 * Connects mongoose to a database private to the calling test file and
 * cleans it between tests. Call once at the top of a test file.
 */
export function useTestDatabase() {
  beforeAll(async () => {
    const uri = process.env.MONGO_TEST_URI;
    if (!uri) throw new Error("MONGO_TEST_URI is missing: is global-setup.ts running?");
    await mongoose.connect(uri, { dbName: `test_${randomUUID()}` });
  });

  afterEach(async () => {
    const collections = await mongoose.connection.db!.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
}
