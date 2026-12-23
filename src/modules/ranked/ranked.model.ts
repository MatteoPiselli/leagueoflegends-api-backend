import { type InferSchemaType, Schema, model } from "mongoose";
import { QUEUES } from "./ranked.types";

const queue = { type: String, required: true, enum: Object.values(QUEUES) };

const entrySchema = new Schema(
  {
    queue,
    tier: { type: String, required: true },
    division: { type: String, required: true },
    lp: { type: Number, required: true },
    wins: { type: Number, required: true },
    losses: { type: Number, required: true },
    hotStreak: { type: Boolean, required: true },
  },
  { _id: false },
);

/** Latest ranked state of a player, replaced on each Riot fetch. */
const rankedSchema = new Schema(
  {
    puuid: { type: String, required: true, unique: true },
    entries: { type: [entrySchema], required: true },
  },
  { timestamps: true },
);

export type RankedDoc = InferSchemaType<typeof rankedSchema>;
export const RankedModel = model("Ranked", rankedSchema);

/**
 * One reading of a queue each time ranked data comes from Riot. Riot keeps
 * no LP history: consecutive readings give the LP of the matches between them (task 8).
 */
const lpSnapshotSchema = new Schema({
  puuid: { type: String, required: true },
  queue,
  tier: { type: String, required: true },
  division: { type: String, required: true },
  lp: { type: Number, required: true },
  wins: { type: Number, required: true },
  losses: { type: Number, required: true },
  at: { type: Date, required: true },
});
lpSnapshotSchema.index({ puuid: 1, queue: 1, at: 1 });

export type LpSnapshotDoc = InferSchemaType<typeof lpSnapshotSchema>;
export const LpSnapshotModel = model("LpSnapshot", lpSnapshotSchema, "lp_snapshots");
