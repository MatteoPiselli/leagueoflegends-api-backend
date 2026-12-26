import { type InferSchemaType, Schema, model } from "mongoose";

const summonerSchema = new Schema(
  {
    puuid: { type: String, required: true, unique: true },
    gameName: { type: String, required: true },
    tagLine: { type: String, required: true },
    /** `gamename#tagline` in lower case: Riot IDs are case-insensitive. */
    riotIdKey: { type: String, required: true },
    profileIconId: { type: Number, required: true },
    summonerLevel: { type: Number, required: true },
  },
  { timestamps: true },
);

// Serves findByRiotId: match on the key, newest first, read in index order.
summonerSchema.index({ riotIdKey: 1, updatedAt: -1 });

export type SummonerDoc = InferSchemaType<typeof summonerSchema>;
export const SummonerModel = model("Summoner", summonerSchema);
