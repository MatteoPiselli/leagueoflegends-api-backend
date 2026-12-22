# Tests

Jest 30 + ts-jest, Supertest for HTTP, `mongodb-memory-server` for a real MongoDB.

```
tests/
  setup-env.ts         # fake environment variables (no test reads .env)
  global-setup.ts      # starts one in-memory MongoDB for the run
  global-teardown.ts   # stops it
  helpers/             # shared helpers (useTestDatabase, ...)
  unit/                # pure functions, services with mocked dependencies
  integration/         # HTTP routes through Supertest, real in-memory MongoDB
```

## Commands

```bash
yarn test              # all tests
yarn test tests/unit   # unit tests only
yarn lint
yarn typecheck
```

## Conventions

- Every module in `src/modules` has unit tests and integration tests.
- An integration test file calls `useTestDatabase()` once: it gets its own database, emptied after each test.
- Riot and Leaguepedia are never called for real: the HTTP client is mocked.
- The first run downloads a `mongod` binary into `~/.cache/mongodb-binaries` (cached in CI).
