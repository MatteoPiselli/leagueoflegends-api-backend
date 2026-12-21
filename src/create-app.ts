import express, { type Express } from "express";

/** Adds middlewares and routes to an Express instance. */
export function configureApp(app: Express): Express {
  app.disable("x-powered-by");
  app.use(express.json({ limit: "10kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ data: { status: "ok" } });
  });

  return app;
}

export function createApp(): Express {
  return configureApp(express());
}
