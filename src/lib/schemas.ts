import { z } from "zod";

/** Riot PUUIDs are 78 characters of base64url; shared by every `/:puuid` route. */
export const puuidParams = z.object({
  puuid: z.string().regex(/^[\w-]{40,100}$/, "Invalid PUUID"),
});
