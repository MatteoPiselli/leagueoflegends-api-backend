/** What the API returns for a player. */
export interface Summoner {
  puuid: string;
  gameName: string;
  tagLine: string;
  profileIconId: number;
  summonerLevel: number;
  updatedAt: Date;
}
