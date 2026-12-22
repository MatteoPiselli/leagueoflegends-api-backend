import mongoose from "mongoose";
import { connectDb, DB_NAME } from "../../src/lib/db";

// Real connection to the in-memory server (CONNECTION_STRING from global-setup).
describe("connectDb against MongoDB", () => {
  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it("opens the database of the rewrite", async () => {
    await connectDb();
    expect(mongoose.connection.readyState).toBe(mongoose.ConnectionStates.connected);
    expect(mongoose.connection.name).toBe(DB_NAME);
  });

  it("reuses the open connection", async () => {
    const connect = jest.spyOn(mongoose, "connect");
    await connectDb();
    expect(connect).not.toHaveBeenCalled();
  });
});
