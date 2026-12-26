import { type InferSchemaType, Schema, model } from "mongoose";

const masterySchema = new Schema(
  {
    championId: { type: Number, required: true },
    level: { type: Number, required: true },
    points: { type: Number, required: true },
    lastPlayedAt: { type: Date, required: true },
  },
  { _id: false },
);

/** Top 3 of a player, replaced as a whole on each Riot fetch. */
const masteriesSchema = new Schema(
  {
    puuid: { type: String, required: true, unique: true },
    champions: { type: [masterySchema], required: true },
  },
  { timestamps: true },
);

export type MasteriesDoc = InferSchemaType<typeof masteriesSchema>;
export const MasteriesModel = model("Masteries", masteriesSchema, "masteries");
