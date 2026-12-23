import { type MatchDoc, MatchListModel, type MatchListDoc, MatchModel } from "./matches.model";
import type { PlayedMatch } from "./lp-change";
import type { Match, MatchRank, Participant, Queue } from "./matches.types";

function toParticipant(p: MatchDoc["participants"][number]): Participant {
  return {
    puuid: p.puuid,
    gameName: p.gameName,
    tagLine: p.tagLine,
    profileIconId: p.profileIconId ?? null,
    championId: p.championId,
    championName: p.championName,
    champLevel: p.champLevel,
    teamId: p.teamId,
    position: p.position,
    win: p.win,
    kills: p.kills,
    deaths: p.deaths,
    assists: p.assists,
    cs: p.cs,
    gold: p.gold,
    damageToChampions: p.damageToChampions,
    visionScore: p.visionScore,
    items: [...p.items],
    summonerSpells: [p.summonerSpells[0] ?? 0, p.summonerSpells[1] ?? 0],
    keystone: p.keystone,
    secondaryStyle: p.secondaryStyle,
  };
}

function toMatch(doc: MatchDoc): Match {
  return {
    matchId: doc.matchId,
    queueId: doc.queueId,
    gameVersion: doc.gameVersion,
    startedAt: doc.startedAt,
    endedAt: doc.endedAt,
    durationSeconds: doc.durationSeconds,
    remake: doc.remake,
    participants: doc.participants.map(toParticipant),
    // Both or neither: they are written together.
    ...(doc.ranks && doc.ranksAt
      ? { ranks: doc.ranks.map((rank) => rank && { tier: rank.tier, division: rank.division }), ranksAt: doc.ranksAt }
      : {}),
  };
}

export async function findList(puuid: string, queue: Queue): Promise<{ matchIds: string[]; updatedAt: Date } | null> {
  const doc = await MatchListModel.findOne({ puuid, queue }).lean<MatchListDoc>().exec();
  return doc && { matchIds: [...doc.matchIds], updatedAt: doc.updatedAt };
}

export async function saveList(puuid: string, queue: Queue, matchIds: string[]): Promise<Date> {
  const doc = await MatchListModel.findOneAndUpdate(
    { puuid, queue },
    { $set: { matchIds } },
    { upsert: true, returnDocument: "after" },
  )
    .lean<MatchListDoc>()
    .orFail()
    .exec();
  return doc.updatedAt;
}

export async function findMatches(matchIds: string[]): Promise<Match[]> {
  const docs = await MatchModel.find({ matchId: { $in: matchIds } }).lean<MatchDoc[]>().exec();
  return docs.map(toMatch);
}

export async function findMatch(matchId: string): Promise<Match | null> {
  const doc = await MatchModel.findOne({ matchId }).lean<MatchDoc>().exec();
  return doc && toMatch(doc);
}

/** Stores matches that are not stored yet; safe when two requests race. */
export async function insertMatches(matches: Match[]): Promise<void> {
  if (matches.length === 0) return;
  await MatchModel.bulkWrite(
    matches.map((match) => ({
      updateOne: { filter: { matchId: match.matchId }, update: { $setOnInsert: match }, upsert: true },
    })),
    { ordered: false },
  );
}

/**
 * The player's stored matches of one queue that ended in [from, to]: what
 * the LP rule calls "known". Remakes are kept: a group that holds one is not certain.
 */
export async function findPlayed(puuid: string, queueId: number, from: Date, to: Date): Promise<PlayedMatch[]> {
  const docs = await MatchModel.find(
    { "participants.puuid": puuid, queueId, endedAt: { $gte: from, $lte: to } },
    { matchId: 1, endedAt: 1, remake: 1, participants: { $elemMatch: { puuid } } },
  )
    .lean<Pick<MatchDoc, "matchId" | "endedAt" | "remake" | "participants">[]>()
    .exec();
  return docs.map((doc) => ({
    matchId: doc.matchId,
    endedAt: doc.endedAt,
    win: doc.participants[0]?.win ?? false,
    remake: doc.remake,
  }));
}

/**
 * The profile icon each of these players wears in their newest stored match that has one, whatever
 * the queue and whoever the match was stored for. A player without any is absent.
 */
export async function findLatestIcons(puuids: string[]): Promise<Map<string, number>> {
  // One match read per player, however many are stored: the index gives the newest first.
  const found = await Promise.all(
    puuids.map((puuid) =>
      MatchModel.findOne(
        { participants: { $elemMatch: { puuid, profileIconId: { $ne: null } } } },
        { participants: { $elemMatch: { puuid } } },
      )
        .sort({ endedAt: -1 })
        .lean<Pick<MatchDoc, "participants">>()
        .exec(),
    ),
  );
  const icons = new Map<string, number>();
  for (const doc of found) {
    const player = doc?.participants[0];
    if (player && player.profileIconId != null) icons.set(player.puuid, player.profileIconId);
  }
  return icons;
}

/** IDs of the stored matches where a player has no profile icon: those stored before it was kept. */
export async function findIdsWithoutIcons(): Promise<string[]> {
  const docs = await MatchModel.find({ "participants.profileIconId": null }, { matchId: 1 }).lean<Pick<MatchDoc, "matchId">[]>().exec();
  return docs.map((doc) => doc.matchId);
}

/** Gives a stored match the players read again from Riot: the one-off backfill of profile icons. */
export async function replaceParticipants(matchId: string, participants: Participant[]): Promise<void> {
  await MatchModel.updateOne({ matchId }, { $set: { participants } }).exec();
}

/** Gives a stored match the ranks of its players, unless it has some already: the first write wins. */
export async function addRanks(matchId: string, ranks: (MatchRank | null)[], ranksAt: Date): Promise<void> {
  await MatchModel.updateOne({ matchId, ranksAt: { $exists: false } }, { $set: { ranks, ranksAt } }).exec();
}
