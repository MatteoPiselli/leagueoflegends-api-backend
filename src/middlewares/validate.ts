import type { Request, RequestHandler, Response } from "express";
import type { z } from "zod";
import { AppError } from "../lib/errors";

const LOCATIONS = ["params", "query", "body"] as const;
type Location = (typeof LOCATIONS)[number];

type Schemas = Partial<Record<Location, z.ZodType>>;
type Input<S extends Schemas> = { [K in keyof S]: S[K] extends z.ZodType ? z.output<S[K]> : never };

export interface ValidationIssue {
  location: Location;
  path: string;
  message: string;
}

/**
 * Parses params, query and body with zod and hands the typed result to the
 * controller. Only parsed values reach the controller, so a query such as
 * `?puuid[$ne]=x` never turns into a MongoDB operator.
 */
export function validate<S extends Schemas>(
  schemas: S,
  handler: (input: Input<S>, req: Request, res: Response) => unknown,
): RequestHandler {
  return async (req, res) => {
    const input: Partial<Record<Location, unknown>> = {};
    const issues: ValidationIssue[] = [];
    for (const location of LOCATIONS) {
      const schema = schemas[location];
      if (!schema) continue;
      const result = schema.safeParse(req[location]);
      if (result.success) {
        input[location] = result.data;
      } else {
        for (const issue of result.error.issues) {
          issues.push({ location, path: issue.path.join("."), message: issue.message });
        }
      }
    }
    if (issues.length > 0) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid request", issues);
    }
    await handler(input as Input<S>, req, res);
  };
}
