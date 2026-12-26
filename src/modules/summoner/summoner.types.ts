/** Riot account-v1 `/accounts/by-riot-id` and `/accounts/by-puuid`. */
export interface RiotAccount {
  puuid: string;
  gameName: string;
  tagLine: string;
}

/** Riot summoner-v4 `/summoners/by-puuid`. */
export interface RiotSummoner {
  puuid: string;
  profileIconId: number;
  summonerLevel: number;
}

/** What the API returns for a player. */
export interface Summoner {
  puuid: string;
  gameName: string;
  tagLine: string;
  profileIconId: number;
  summonerLevel: number;
  updatedAt: Date;
}
