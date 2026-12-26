import { readFileSync } from "node:fs";
import { join } from "node:path";

// Vercel's zero-config Express detection rejects an entry file that does not
// import `express` itself ("No entrypoint found which imports express").
// CI cannot run that detector, so this guards the rule.
describe("Vercel entry point", () => {
  const source = readFileSync(join(__dirname, "../../src/app.ts"), "utf8");

  it("imports express directly", () => {
    expect(source).toMatch(/^import express from "express";$/m);
  });

  it("exports the app as module.exports", () => {
    expect(source).toMatch(/^export = app;$/m);
  });
});

describe("vercel.json", () => {
  const config = JSON.parse(readFileSync(join(__dirname, "../../vercel.json"), "utf8")) as Record<string, unknown>;

  // `builds` or `routes` would switch Vercel back to the legacy mode and skip
  // the Express detection the entry point relies on.
  it("keeps the zero-config Express detection", () => {
    expect(config).not.toHaveProperty("builds");
    expect(config).not.toHaveProperty("routes");
  });

  it("runs the functions in Paris, next to Riot EUW", () => {
    expect(config.regions).toEqual(["cdg1"]);
  });
});
