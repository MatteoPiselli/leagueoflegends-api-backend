import { z } from "zod";
import { EXPIRY_DAYS } from "./access.types";

const discordId = z.string().regex(/^\d{17,20}$/, "Invalid Discord ID");
const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Invalid e-mail").max(254));

// Both are shown on the admin page, so they are checked here. No invisible
// or direction-changing character in the name, and the avatar must be a
// Discord avatar (a user's own, or one of the default ones): no other host,
// no other folder of the CDN, no query besides the size.
const username = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[^\p{C}\p{Zl}\p{Zp}]+$/u, "Invalid username");
const avatarUrl = z
  .string()
  .max(300)
  .regex(
    /^https:\/\/cdn\.discordapp\.com\/(?:avatars\/\d{17,20}\/[\w-]+|embed\/avatars\/\d{1,2})\.(?:png|webp|gif|jpg)(?:\?size=\d{2,4})?$/,
    "Invalid avatar URL",
  );
const discordProfile = { username, avatarUrl: avatarUrl.nullish().transform((value) => value ?? null) };

const discordIdentity = z.object({ type: z.literal("discord"), identifier: discordId });
const emailIdentity = z.object({ type: z.literal("email"), identifier: email });

/** An identity confirmed by Auth.js: a Discord ID or an e-mail. */
export const identity = z.discriminatedUnion("type", [discordIdentity, emailIdentity]);

/**
 * Body of the access check. At sign-in Next adds the Discord profile, so that
 * the entry keeps the current name and avatar; session checks send none.
 */
export const checkBody = z.discriminatedUnion("type", [
  discordIdentity.extend({ username: username.optional(), avatarUrl: discordProfile.avatarUrl }),
  emailIdentity,
]);

const expiresInDays = z.literal([...EXPIRY_DAYS, null]);

export const newEntry = z.intersection(
  identity,
  z.object({
    label: z.string().trim().min(1).max(80),
    expiresInDays,
  }),
);

export const newRequest = z.object({ identifier: discordId, ...discordProfile });

export const acceptBody = z.object({ expiresInDays });

/** `:id` of an entry or of a request. */
export const idParams = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/, "Invalid ID"),
});
