import express from "express";
import request from "supertest";
import { z } from "zod";
import { errorHandler } from "../../../src/middlewares/error-handler";
import { validate } from "../../../src/middlewares/validate";

function appWith(handler: express.RequestHandler) {
  const app = express();
  app.use(express.json());
  app.post("/items/:id", handler);
  app.use(errorHandler);
  return app;
}

const schemas = {
  params: z.object({ id: z.string().regex(/^\d+$/) }),
  query: z.object({ count: z.coerce.number().int().min(1).max(20).default(10) }),
  body: z.object({ name: z.string() }),
};

describe("validate", () => {
  it("hands parsed, typed values to the handler", async () => {
    const handler = jest.fn((input: { params: { id: string }; query: { count: number }; body: { name: string } }, _req, res: express.Response) => {
      res.json(input);
    });
    const res = await request(appWith(validate(schemas, handler))).post("/items/42?count=5").send({ name: "Ahri" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ params: { id: "42" }, query: { count: 5 }, body: { name: "Ahri" } });
  });

  it("applies schema defaults", async () => {
    const app = appWith(validate(schemas, (input, _req, res) => res.json(input.query)));
    const res = await request(app).post("/items/1").send({ name: "x" });
    expect(res.body).toEqual({ count: 10 });
  });

  it("collects every issue in a 400 without calling the handler", async () => {
    const handler = jest.fn();
    const res = await request(appWith(validate(schemas, handler))).post("/items/abc?count=99").send({});

    expect(handler).not.toHaveBeenCalled();
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details.map((d: { location: string; path: string }) => `${d.location}.${d.path}`)).toEqual([
      "params.id",
      "query.count",
      "body.name",
    ]);
  });

  it("refuses operator objects where a string is expected", async () => {
    const app = appWith(validate({ query: z.object({ puuid: z.string() }) }, (_input, _req, res) => res.json({})));
    const res = await request(app).post("/items/1?puuid[$ne]=x");
    expect(res.status).toBe(400);
  });

  it("forwards an error thrown by the handler", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const app = appWith(
      validate({}, () => {
        throw new Error("boom");
      }),
    );
    const res = await request(app).post("/items/1");
    expect(res.status).toBe(500);
  });
});
