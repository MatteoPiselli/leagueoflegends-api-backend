import { AppError } from "../../../src/lib/errors";
import { backfillProfileIcons } from "../../../src/modules/matches/backfill-icons";
import { MatchModel } from "../../../src/modules/matches/matches.model";
import { findMatch } from "../../../src/modules/matches/matches.repository";
import { toMatch } from "../../../src/modules/matches/matches.service";
import { useTestDatabase } from "../../helpers/mongo";
import { mockRiot } from "../../helpers/riot";
import { riotMatch } from "../../helpers/riot-match";

useTestDatabase();

const PUUID = "p".repeat(78);

/** Stores a match as the database held it before icons were kept: no field at all. */
async function storeWithoutIcons(matchId: string) {
  const match = toMatch(riotMatch(matchId, PUUID));
  await MatchModel.collection.insertOne({ ...match, participants: match.participants.map(({ profileIconId: _dropped, ...rest }) => rest) });
}

describe("backfillProfileIcons", () => {
  it("reads again the matches without icons, and only those", async () => {
    await storeWithoutIcons("EUW1_1");
    await storeWithoutIcons("EUW1_2");
    await MatchModel.create(toMatch(riotMatch("EUW1_3", PUUID)));
    const get = mockRiot({
      "/lol/match/v5/matches/EUW1_1": riotMatch("EUW1_1", PUUID),
      "/lol/match/v5/matches/EUW1_2": riotMatch("EUW1_2", PUUID),
    });
    const sleep = jest.fn(() => Promise.resolve());

    await expect(backfillProfileIcons(2_500, undefined, sleep)).resolves.toEqual({ found: 2, updated: 2, skipped: 0, failed: 0 });

    expect(get).toHaveBeenCalledTimes(2);
    // A pause between two calls, none before the first.
    expect(sleep.mock.calls).toEqual([[2_500]]);
    const repaired = await findMatch("EUW1_1");
    expect(repaired?.participants.map((p) => p.profileIconId)).toEqual(Array(10).fill(29));
    // The rest of the match is as it was.
    expect(repaired).toEqual(toMatch(riotMatch("EUW1_1", PUUID)));

    // Nothing left to do on a second run.
    await expect(backfillProfileIcons(0, undefined, sleep)).resolves.toEqual({ found: 0, updated: 0, skipped: 0, failed: 0 });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("skips a match Riot no longer serves and goes on", async () => {
    await storeWithoutIcons("EUW1_1");
    await storeWithoutIcons("EUW1_2");
    mockRiot({ "/lol/match/v5/matches/EUW1_2": riotMatch("EUW1_2", PUUID) });

    const result = await backfillProfileIcons(0, undefined, () => Promise.resolve());

    expect(result).toEqual({ found: 2, updated: 1, skipped: 1, failed: 0 });
  });

  it("names a match Riot could not give, waits and goes on", async () => {
    await storeWithoutIcons("EUW1_1");
    await storeWithoutIcons("EUW1_2");
    mockRiot({
      "/lol/match/v5/matches/EUW1_1": new AppError(503, "RIOT_RATE_LIMITED", "Riot API is busy, try again later"),
      "/lol/match/v5/matches/EUW1_2": riotMatch("EUW1_2", PUUID),
    });
    const lines: string[] = [];
    const sleep = jest.fn(() => Promise.resolve());

    const result = await backfillProfileIcons(100, (line) => lines.push(line), sleep);

    expect(result).toEqual({ found: 2, updated: 1, skipped: 0, failed: 1 });
    expect(lines).toEqual(["EUW1_1 failed: Riot API is busy, try again later"]);
    // A long pause after the failure, then the usual one before the next match.
    expect(sleep.mock.calls).toEqual([[1_200], [100]]);
    expect((await findMatch("EUW1_1"))?.participants[0]?.profileIconId).toBeNull();
  });

  it("stops after five failures in a row", async () => {
    const ids = ["EUW1_1", "EUW1_2", "EUW1_3", "EUW1_4", "EUW1_5", "EUW1_6", "EUW1_7"];
    for (const id of ids) await storeWithoutIcons(id);
    const get = mockRiot(Object.fromEntries(ids.map((id) => [`/lol/match/v5/matches/${id}`, new AppError(502, "RIOT_UNAVAILABLE", "Riot API is unavailable")])));

    const result = await backfillProfileIcons(0, undefined, () => Promise.resolve());

    expect(result).toMatchObject({ found: 7, updated: 0, failed: 5 });
    expect(get).toHaveBeenCalledTimes(5);
  });

  it("leaves a match as it is when Riot gives no icon for it", async () => {
    await storeWithoutIcons("EUW1_1");
    const riot = riotMatch("EUW1_1", PUUID);
    for (const p of riot.info.participants) delete p.profileIcon;
    mockRiot({ "/lol/match/v5/matches/EUW1_1": riot });

    await expect(backfillProfileIcons(0)).resolves.toEqual({ found: 1, updated: 0, skipped: 1, failed: 0 });
  });
});
