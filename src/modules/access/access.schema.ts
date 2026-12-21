import { z } from "zod";
import { EXPIRY_DAYS } from "./access.types";

const discordId = z.string().regex(/^\d{17,20}$/, "Invalid Discord ID");
const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Invalid e-mail").max(254));

/** An identity confirmed by Auth.js: a Discord ID or an e-mail. */
export const identity = z.discriminatedUnion("type", [
  z.object({ type: z.literal("discord"), identifier: discordId }),
  z.object({ type: z.literal("email"), identifier: email }),
]);

export const newEntry = z.intersection(
  identity,
  z.object({
    label: z.string().trim().min(1).max(80),
    expiresInDays: z.literal([...EXPIRY_DAYS, null]),
  }),
);

export const entryIdParams = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/, "Invalid entry ID"),
});
