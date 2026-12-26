import { getEnv } from "../config/env";

/** The owner as Next names users in `X-User-Id`: `discord:<OWNER_DISCORD_ID>`. */
export const ownerUserId = () => `discord:${getEnv().OWNER_DISCORD_ID}`;
