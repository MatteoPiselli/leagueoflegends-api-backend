import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Phase 1 rule: every module ships unit tests and Supertest integration tests.
const root = join(__dirname, "../..");
const modules = readdirSync(join(root, "src/modules"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

describe("module tests", () => {
  it.each(modules)("%s has unit tests and an integration test", (name) => {
    const unitDir = join(root, "tests/unit/modules", name);
    const unitTests = existsSync(unitDir) ? readdirSync(unitDir).filter((file) => file.endsWith(".test.ts")) : [];
    expect(unitTests).not.toHaveLength(0);
    expect(existsSync(join(root, "tests/integration/modules", `${name}.test.ts`))).toBe(true);
  });
});
