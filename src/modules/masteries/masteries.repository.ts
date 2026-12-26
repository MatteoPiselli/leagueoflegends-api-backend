import { type MasteriesDoc, MasteriesModel } from "./masteries.model";
import type { Masteries, Mastery } from "./masteries.types";

function toMasteries(doc: MasteriesDoc): Masteries {
  return {
    champions: doc.champions.map(({ championId, level, points, lastPlayedAt }) => ({
      championId,
      level,
      points,
      lastPlayedAt,
    })),
    updatedAt: doc.updatedAt,
  };
}

export async function find(puuid: string): Promise<Masteries | null> {
  const doc = await MasteriesModel.findOne({ puuid }).lean<MasteriesDoc>().exec();
  return doc && toMasteries(doc);
}

/** Replaces the whole top 3: a champion that left it does not linger. */
export async function save(puuid: string, champions: Mastery[]): Promise<Masteries> {
  const doc = await MasteriesModel.findOneAndUpdate(
    { puuid },
    { $set: { champions } },
    { upsert: true, returnDocument: "after" },
  )
    .lean<MasteriesDoc>()
    .orFail()
    .exec();
  return toMasteries(doc);
}
