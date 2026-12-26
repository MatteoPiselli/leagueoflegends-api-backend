import { LpSnapshotModel, type RankedDoc, RankedModel } from "./ranked.model";
import type { Queue, RankedEntry } from "./ranked.types";

export interface StoredRanked {
  entries: RankedEntry[];
  updatedAt: Date;
}

function toStored(doc: RankedDoc): StoredRanked {
  return {
    entries: doc.entries.map(({ queue, tier, division, lp, wins, losses, hotStreak }) => ({
      queue,
      tier,
      division,
      lp,
      wins,
      losses,
      hotStreak,
    })),
    updatedAt: doc.updatedAt,
  };
}

export async function find(puuid: string): Promise<StoredRanked | null> {
  const doc = await RankedModel.findOne({ puuid }).lean<RankedDoc>().exec();
  return doc && toStored(doc);
}

/** Replaces the player's ranked state and records one LP reading per queue. */
export async function save(puuid: string, entries: RankedEntry[], at: Date): Promise<StoredRanked> {
  const [doc] = await Promise.all([
    RankedModel.findOneAndUpdate({ puuid }, { $set: { entries } }, { upsert: true, returnDocument: "after" })
      .lean<RankedDoc>()
      .orFail()
      .exec(),
    entries.length > 0 &&
      LpSnapshotModel.insertMany(
        entries.map(({ queue, tier, division, lp, wins, losses }) => ({ puuid, queue, tier, division, lp, wins, losses, at })),
      ),
  ]);
  return toStored(doc);
}

/** LP readings of one queue taken at or after `from`, oldest first. */
export async function findReadings(puuid: string, queue: Queue, from: Date) {
  const docs = await LpSnapshotModel.find({ puuid, queue, at: { $gte: from } })
    .sort({ at: 1 })
    .lean()
    .exec();
  return docs.map(({ tier, division, lp, wins, losses, at }) => ({ tier, division, lp, wins, losses, at }));
}
