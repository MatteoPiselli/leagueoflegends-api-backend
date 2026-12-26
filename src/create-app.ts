import express, { type Express } from "express";
import helmet from "helmet";
import { ensureDb } from "./lib/db";
import { errorHandler } from "./middlewares/error-handler";
import { internalAuth } from "./middlewares/internal-auth";
import { notFound } from "./middlewares/not-found";
import { type Limits, rateLimits } from "./middlewares/rate-limit";
import { accessRouter } from "./modules/access/access.routes";
import { championStatsRouter } from "./modules/champion-stats/champion-stats.routes";
import { esportRouter } from "./modules/esport/esport.routes";
import { matchesRouter, playerMatchesRouter } from "./modules/matches/matches.routes";
import { masteriesRouter } from "./modules/masteries/masteries.routes";
import { profileInsightsRouter } from "./modules/profile-insights/profile-insights.routes";
import { refreshRouter } from "./modules/refresh/refresh.routes";
import { rankedRouter } from "./modules/ranked/ranked.routes";
import { summonerRouter } from "./modules/summoner/summoner.routes";

export interface AppOptions {
  limits?: Limits;
}

/** Adds middlewares and routes to an Express instance. */
export function configureApp(app: Express, options: AppOptions = {}): Express {
  // Vercel's edge is the single proxy in front of the function.
  app.set("trust proxy", 1);
  app.use(helmet());

  // Order matters: reject unknown callers before parsing anything or
  // touching the database.
  app.use(internalAuth);
  app.use(rateLimits(options.limits));
  app.use(express.json({ limit: "10kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ data: { status: "ok" } });
  });

  // Every route below needs MongoDB; /api/health stays up without it.
  app.use(ensureDb);
  app.use("/api/summoners", summonerRouter, rankedRouter, masteriesRouter, playerMatchesRouter, championStatsRouter, profileInsightsRouter, refreshRouter);
  app.use("/api/matches", matchesRouter);
  app.use("/api/esport", esportRouter);
  app.use("/internal/access", accessRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

export function createApp(options?: AppOptions): Express {
  return configureApp(express(), options);
}
