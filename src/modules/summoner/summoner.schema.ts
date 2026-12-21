import { z } from "zod";

/**
 * Riot ID parts as Riot allows them: game name 3 to 16 characters (letters,
 * digits, spaces, `_` and `.`), tag 3 to 5 letters or digits. Bounds are a
 * little wider so that older accounts are not refused.
 */
export const riotIdParams = z.object({
  gameName: z
    .string()
    .trim()
    .regex(/^[\p{L}\p{N} _.]{1,16}$/u, "Invalid game name"),
  tagLine: z
    .string()
    .trim()
    .regex(/^[\p{L}\p{N}]{2,5}$/u, "Invalid tag line"),
});

/** Riot PUUIDs are 78 characters of base64url. */
export const puuidParams = z.object({
  puuid: z.string().regex(/^[\w-]{40,100}$/, "Invalid PUUID"),
});
