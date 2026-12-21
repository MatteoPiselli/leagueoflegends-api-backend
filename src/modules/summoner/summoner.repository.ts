import type { Summoner } from "./summoner.types";
import { type SummonerDoc, SummonerModel } from "./summoner.model";

export function riotIdKey(gameName: string, tagLine: string): string {
  return `${gameName}#${tagLine}`.toLowerCase();
}

/** Only these fields leave the database: no `_id`, `__v` or `riotIdKey`. */
function toSummoner(doc: SummonerDoc): Summoner {
  const { puuid, gameName, tagLine, profileIconId, summonerLevel, updatedAt } = doc;
  return { puuid, gameName, tagLine, profileIconId, summonerLevel, updatedAt };
}

/**
 * Most recently updated player with this Riot ID. A Riot ID can move to
 * another account, so an older document may still carry it.
 */
export async function findByRiotId(gameName: string, tagLine: string): Promise<Summoner | null> {
  const doc = await SummonerModel.findOne({ riotIdKey: riotIdKey(gameName, tagLine) })
    .sort({ updatedAt: -1 })
    .lean<SummonerDoc>()
    .exec();
  return doc && toSummoner(doc);
}

export async function findByPuuid(puuid: string): Promise<Summoner | null> {
  const doc = await SummonerModel.findOne({ puuid }).lean<SummonerDoc>().exec();
  return doc && toSummoner(doc);
}

/** Creates or replaces the player identified by `puuid`. */
export async function save(summoner: Omit<Summoner, "updatedAt">): Promise<Summoner> {
  const doc = await SummonerModel.findOneAndUpdate(
    { puuid: summoner.puuid },
    { $set: { ...summoner, riotIdKey: riotIdKey(summoner.gameName, summoner.tagLine) } },
    { upsert: true, returnDocument: "after" },
  )
    .lean<SummonerDoc>()
    .orFail()
    .exec();
  return toSummoner(doc);
}
