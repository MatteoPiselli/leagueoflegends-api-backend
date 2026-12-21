import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CONNECTION_STRING: z.string().regex(/^mongodb(\+srv)?:\/\//),
  RIOT_API_KEY: z.string().min(1),
  INTERNAL_API_TOKEN: z.string().min(32),
  OWNER_DISCORD_ID: z.string().regex(/^\d{17,20}$/),
  /** Public key of the lolesports site API; without it, esport data comes from Leaguepedia only. */
  LOLESPORTS_API_KEY: z.string().min(1).optional(),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Validates the environment. Empty strings count as missing (Vercel and
 * `.env` files often hold `KEY=`). The error lists variable names only,
 * never their values.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const input = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ""));
  const result = envSchema.safeParse(input);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Invalid environment variables: ${names.join(", ")}`);
  }
  return result.data;
}

let cached: Env | undefined;

/** Validated environment, parsed on first use. */
export function getEnv(): Env {
  cached ??= loadEnv();
  return cached;
}
