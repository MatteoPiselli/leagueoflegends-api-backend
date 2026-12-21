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
