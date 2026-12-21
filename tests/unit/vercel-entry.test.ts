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
