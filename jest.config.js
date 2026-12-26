/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: "node",
  roots: ["<rootDir>/tests"],
  testMatch: ["**/*.test.ts"],
  transform: { "^.+\\.ts$": ["ts-jest", { tsconfig: "tsconfig.json" }] },
  setupFiles: ["<rootDir>/tests/setup-env.ts"],
  globalSetup: "<rootDir>/tests/global-setup.ts",
  globalTeardown: "<rootDir>/tests/global-teardown.ts",
  clearMocks: true,
  restoreMocks: true,
  testTimeout: 15000,
  // Read with `yarn test:coverage` (run by the CI). src/local.ts only starts a
  // local server, so it is left out.
  collectCoverageFrom: ["src/**/*.ts", "!src/local.ts", "!src/scripts/**"],
  coverageReporters: ["text-summary", "text"],
  // A little under the level reached at the end of phase 1 (99 / 90 / 99 / 99).
  coverageThreshold: { global: { statements: 95, branches: 85, functions: 95, lines: 95 } },
};
