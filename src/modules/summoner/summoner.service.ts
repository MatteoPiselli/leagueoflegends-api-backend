import { isFresh } from "../../lib/cache";
import { playerNotFound } from "../../lib/errors";
import { orNotFound, riot, riotPath } from "../../lib/riot/client";
import * as repository from "./summoner.repository";
import { type RiotAccount, riotAccount, type RiotSummoner, riotSummoner } from "./summoner.riot";
import type { Summoner } from "./summoner.types";

export const SUMMONER_CACHE_MS = 24 * 60 * 60 * 1000;

const notFound = () => playerNotFound("No EUW player with this Riot ID");

const fetchAccount = (path: string) => orNotFound(riot.get("regional", path, riotAccount), notFound);
const fetchProfile = (puuid: string) =>
  orNotFound(riot.get("platform", riotPath`/lol/summoner/v4/summoners/by-puuid/${puuid}`, riotSummoner), notFound);

function save(account: RiotAccount, profile: RiotSummoner): Promise<Summoner> {
  return repository.save({
    puuid: account.puuid,
    // Riot's spelling, not the user's: "faker#kr1" is stored as "Faker#KR1".
    gameName: account.gameName,
    tagLine: account.tagLine,
    profileIconId: profile.profileIconId,
    summonerLevel: profile.summonerLevel,
  });
}

/**
 * Player by Riot ID (`gameName#tagLine`), from the database when it is less
 * than 24 h old, otherwise from Riot.
 */
export async function getByRiotId(gameName: string, tagLine: string, now = Date.now()): Promise<Summoner> {
  const cached = await repository.findByRiotId(gameName, tagLine);
  if (cached && isFresh(cached.updatedAt, SUMMONER_CACHE_MS, now)) return cached;

  const account = await fetchAccount(riotPath`/riot/account/v1/accounts/by-riot-id/${gameName}/${tagLine}`);
  return save(account, await fetchProfile(account.puuid));
}

/** Player by PUUID, with the same 24 h cache (`maxAgeMs` shortens it, for « Mettre à jour »). */
export async function getByPuuid(puuid: string, now = Date.now(), maxAgeMs = SUMMONER_CACHE_MS): Promise<Summoner> {
  const cached = await repository.findByPuuid(puuid);
  if (cached && isFresh(cached.updatedAt, maxAgeMs, now)) return cached;

  // The PUUID is known: both Riot calls can leave together.
  const [account, profile] = await Promise.all([
    fetchAccount(riotPath`/riot/account/v1/accounts/by-puuid/${puuid}`),
    fetchProfile(puuid),
  ]);
  return save(account, profile);
}
