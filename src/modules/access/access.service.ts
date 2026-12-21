import { AppError } from "../../lib/errors";
import { ownerUserId } from "../../lib/owner";
import * as repository from "./access.repository";
import {
  type AccessCheck,
  type AccessEntry,
  type AccessRequestList,
  type AccessType,
  type DiscordProfile,
  type ExpiryDays,
  MAX_PENDING_REQUESTS,
} from "./access.types";

const DAY_MS = 24 * 60 * 60 * 1000;

export const isOwner = (type: AccessType, identifier: string) => `${type}:${identifier}` === ownerUserId();

const isExpired = (entry: AccessEntry, now: number) => entry.expiresAt !== null && entry.expiresAt.getTime() <= now;

const expiryDate = (days: ExpiryDays, now: number) => (days === null ? null : new Date(now + days * DAY_MS));

/** May this identity use the app? The owner always may; others need a live invitation. */
export async function check(type: AccessType, identifier: string, now = Date.now()): Promise<AccessCheck> {
  if (isOwner(type, identifier)) return { allowed: true, owner: true, expiresAt: null };
  const entry = await repository.find(type, identifier);
  if (!entry || isExpired(entry, now)) return { allowed: false, owner: false, expiresAt: null };
  return { allowed: true, owner: false, expiresAt: entry.expiresAt };
}

/**
 * Sign-in check of a Discord account: same answer as `check`, and a guest's
 * entry takes the name and avatar Discord has just confirmed.
 */
export async function checkDiscordSignIn(identifier: string, profile: DiscordProfile, now = Date.now()): Promise<AccessCheck> {
  const result = await check("discord", identifier, now);
  if (result.allowed && !result.owner) await repository.updateDiscordProfile(identifier, profile);
  return result;
}

export async function listEntries(now = Date.now()) {
  return (await repository.list()).map((entry) => ({ ...entry, expired: isExpired(entry, now) }));
}

export async function addEntry(
  input: { type: AccessType; identifier: string; label: string; expiresInDays: ExpiryDays },
  now = Date.now(),
): Promise<AccessEntry> {
  const entry = await repository.add({
    type: input.type,
    identifier: input.identifier,
    label: input.label,
    expiresAt: expiryDate(input.expiresInDays, now),
  });
  if (!entry) throw new AppError(409, "ACCESS_ENTRY_EXISTS", "This person is already on the list");
  // The owner has answered by hand: a request left behind could later overwrite this entry.
  if (entry.type === "discord") await repository.removeRequestOf(entry.identifier);
  return entry;
}

export async function removeEntry(id: string): Promise<void> {
  if (!(await repository.remove(id))) throw new AppError(404, "ACCESS_ENTRY_NOT_FOUND", "No such entry");
}

/**
 * Files the access request of a Discord account that is not allowed in, or
 * refreshes the one it already has. `queued: false` means the queue is full
 * and nothing was stored.
 */
export async function requestAccess(
  identifier: string,
  profile: DiscordProfile,
  now = Date.now(),
): Promise<{ queued: boolean }> {
  if ((await check("discord", identifier, now)).allowed) {
    throw new AppError(409, "ACCESS_ALREADY_GRANTED", "This account already has access");
  }
  const requestedAt = new Date(now);
  if (await repository.refreshRequest(identifier, profile, requestedAt)) return { queued: true };
  // Count then insert: two new accounts at once may pass the cap by one, which is harmless.
  if ((await repository.countRequests()) >= MAX_PENDING_REQUESTS) return { queued: false };
  await repository.createRequest(identifier, profile, requestedAt);
  return { queued: true };
}

export async function listRequests(): Promise<AccessRequestList> {
  const requests = await repository.listRequests();
  return { requests, full: requests.length >= MAX_PENDING_REQUESTS };
}

/**
 * Puts the account on the list, or renews its expired entry, then drops the
 * request. In that order: if the second step fails the request is still
 * there and accepting again repairs everything.
 */
export async function acceptRequest(id: string, expiresInDays: ExpiryDays, now = Date.now()): Promise<AccessEntry> {
  const request = await repository.findRequest(id);
  if (!request) throw requestNotFound();
  const entry = await repository.grantDiscord(
    request.identifier,
    { username: request.username, avatarUrl: request.avatarUrl },
    expiryDate(expiresInDays, now),
  );
  await repository.removeRequest(id);
  return entry;
}

/** The person may ask again by signing in. */
export async function refuseRequest(id: string): Promise<void> {
  if (!(await repository.removeRequest(id))) throw requestNotFound();
}

const requestNotFound = () => new AppError(404, "ACCESS_REQUEST_NOT_FOUND", "No such request");
