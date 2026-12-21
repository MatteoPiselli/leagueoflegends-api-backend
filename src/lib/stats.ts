/** Rounds to one decimal, the precision the app shows. */
export const round1 = (value: number) => Math.round(value * 10) / 10;

export const winrate = (wins: number, games: number) => (games === 0 ? 0 : round1((wins / games) * 100));

/** (kills + assists) / deaths; `null` for a deathless record ("Perfect"). */
export const kda = (kills: number, deaths: number, assists: number) =>
  deaths === 0 ? null : Math.round(((kills + assists) / deaths) * 100) / 100;
