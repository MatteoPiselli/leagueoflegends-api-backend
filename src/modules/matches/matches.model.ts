import { type InferSchemaType, Schema, model } from "mongoose";

const participantSchema = new Schema(
  {
    puuid: { type: String, required: true },
    gameName: { type: String, required: true },
    tagLine: { type: String, required: true },
    // Absent from the matches stored before the icon was kept, until the one-off backfill reads them again.
    profileIconId: { type: Number, default: null },
    championId: { type: Number, required: true },
    championName: { type: String, required: true },
    champLevel: { type: Number, required: true },
    teamId: { type: Number, required: true },
    position: { type: String, default: "" },
    win: { type: Boolean, required: true },
    kills: { type: Number, required: true },
    deaths: { type: Number, required: true },
    assists: { type: Number, required: true },
    cs: { type: Number, required: true },
    gold: { type: Number, required: true },
    damageToChampions: { type: Number, required: true },
    visionScore: { type: Number, required: true },
    items: { type: [Number], required: true },
    summonerSpells: { type: [Number], required: true },
    keystone: { type: Number, required: true },
    secondaryStyle: { type: Number, required: true },
  },
  { _id: false },
);

const rankSchema = new Schema({ tier: { type: String, required: true }, division: { type: String, required: true } }, { _id: false });

/**
 * A finished match: written once. Only the one-off backfill of profile icons and the ranks read
 * when its detail is first opened write to it again.
 */
const matchSchema = new Schema({
  matchId: { type: String, required: true, unique: true },
  queueId: { type: Number, required: true },
  gameVersion: { type: String, required: true },
  startedAt: { type: Date, required: true },
  endedAt: { type: Date, required: true },
  durationSeconds: { type: Number, required: true },
  remake: { type: Boolean, required: true },
  participants: { type: [participantSchema], required: true },
  // One per participant, `null` for an unranked player. No default: a match without ranks has no such field.
  ranks: { type: [rankSchema], default: undefined },
  ranksAt: { type: Date },
});
// A player's matches, newest first: LP rule, champion stats and insights.
matchSchema.index({ "participants.puuid": 1, queueId: 1, endedAt: -1 });
// A player's newest match whatever the queue: the icon of a teammate in "Played with".
matchSchema.index({ "participants.puuid": 1, endedAt: -1 });

export type MatchDoc = InferSchemaType<typeof matchSchema>;
export const MatchModel = model("Match", matchSchema);

/** The last match IDs of a player for one queue filter, cached 5 min. */
const matchListSchema = new Schema(
  {
    puuid: { type: String, required: true },
    queue: { type: String, required: true },
    matchIds: { type: [String], required: true },
  },
  { timestamps: true },
);
matchListSchema.index({ puuid: 1, queue: 1 }, { unique: true });

export type MatchListDoc = InferSchemaType<typeof matchListSchema>;
export const MatchListModel = model("MatchList", matchListSchema, "match_lists");
