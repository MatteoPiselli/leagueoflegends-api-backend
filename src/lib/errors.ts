/**
 * Error with an HTTP status and a stable code for the Next server. The
 * message is sent to the client as is: never put Riot or database details in it.
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

/** 404 shared by every player route: Riot knows no such player on EUW. */
export const playerNotFound = (message = "No EUW player with this PUUID") =>
  new AppError(404, "SUMMONER_NOT_FOUND", message);
