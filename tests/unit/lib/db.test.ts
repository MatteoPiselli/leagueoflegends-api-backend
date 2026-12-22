import express from "express";
import request from "supertest";

type DbModule = typeof import("../../../src/lib/db");
type Mongoose = typeof import("mongoose");

/** Fresh copies of db.ts and mongoose, so the cached promise starts empty. */
function load(): { db: DbModule; mongoose: Mongoose } {
  let loaded!: { db: DbModule; mongoose: Mongoose };
  jest.isolateModules(() => {
    /* eslint-disable @typescript-eslint/no-require-imports -- isolateModules needs synchronous require */
    loaded = {
      mongoose: require("mongoose") as Mongoose,
      db: require("../../../src/lib/db") as DbModule,
    };
    /* eslint-enable @typescript-eslint/no-require-imports */
  });
  return loaded;
}

describe("connectDb", () => {
  it("connects to the database of the rewrite with a short timeout", async () => {
    const { db, mongoose } = load();
    const connect = jest.spyOn(mongoose, "connect").mockResolvedValue(mongoose);

    await db.connectDb();

    expect(connect).toHaveBeenCalledWith(
      process.env.CONNECTION_STRING,
      expect.objectContaining({ dbName: "summonerfinder-v2", serverSelectionTimeoutMS: 5000 }),
    );
  });

  // The old database, `summonerFinder`, lives on the same cluster: MongoDB
  // refuses any write to a name that differs from it only by case.
  it("uses a name that does not collide with the old database", () => {
    expect(load().db.DB_NAME.toLowerCase()).not.toBe("summonerfinder");
  });

  it("shares one attempt between concurrent callers", async () => {
    const { db, mongoose } = load();
    const connect = jest.spyOn(mongoose, "connect").mockResolvedValue(mongoose);

    await Promise.all([db.connectDb(), db.connectDb(), db.connectDb()]);

    expect(connect).toHaveBeenCalledTimes(1);
  });

  it("retries after a failed attempt", async () => {
    const { db, mongoose } = load();
    const connect = jest
      .spyOn(mongoose, "connect")
      .mockRejectedValueOnce(new Error("unreachable"))
      .mockResolvedValueOnce(mongoose);

    await expect(db.connectDb()).rejects.toThrow("unreachable");
    await expect(db.connectDb()).resolves.toBe(mongoose);
    expect(connect).toHaveBeenCalledTimes(2);
  });
});

describe("ensureDb", () => {
  function appWith(db: DbModule) {
    const app = express();
    app.use(db.ensureDb);
    app.get("/x", (_req, res) => {
      res.json({ ok: true });
    });
    return app;
  }

  it("lets the request through once connected", async () => {
    const { db, mongoose } = load();
    jest.spyOn(mongoose, "connect").mockResolvedValue(mongoose);

    const res = await request(appWith(db)).get("/x");

    expect(res.status).toBe(200);
  });

  it("hands a connection failure to the error handler", async () => {
    const { db, mongoose } = load();
    jest.spyOn(mongoose, "connect").mockRejectedValue(new Error("unreachable"));
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    const res = await request(appWith(db)).get("/x");

    expect(res.status).toBe(500);
  });
});
