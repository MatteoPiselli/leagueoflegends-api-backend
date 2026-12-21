import { z } from "zod";

export const championStatsQuery = z.object({
  queue: z.enum(["solo", "flex", "normal"]).default("solo"),
});
