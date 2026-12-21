import { AppError } from "../../lib/errors";
import { ownerUserId } from "../../lib/owner";
import * as repository from "./access.repository";
import type { AccessCheck, AccessEntry, AccessType } from "./access.types";

const DAY_MS = 24 * 60 * 60 * 1000;

export const isOwner = (type: AccessType, identifier: string) => `${type}:${identifier}` === ownerUserId();

const isExpired = (entry: AccessEntry, now: number) => entry.expiresAt !== null && entry.expiresAt.getTime() <= now;

/** May this identity use the app? The owner always may; others need a live invitation. */
export async function check(type: AccessType, identifier: string, now = Date.now()): Promise<AccessCheck> {
  if (isOwner(type, identifier)) return { allowed: true, owner: true, expiresAt: null };
  const entry = await repository.find(type, identifier);
  if (!entry || isExpired(entry, now)) return { allowed: false, owner: false, expiresAt: null };
  return { allowed: true, owner: false, expiresAt: entry.expiresAt };
}

export async function listEntries(now = Date.now()) {
  return (await repository.list()).map((entry) => ({ ...entry, expired: isExpired(entry, now) }));
}

export async function addEntry(
  input: { type: AccessType; identifier: string; label: string; expiresInDays: number | null },
  now = Date.now(),
): Promise<AccessEntry> {
  const entry = await repository.add({
    type: input.type,
    identifier: input.identifier,
    label: input.label,
    expiresAt: input.expiresInDays === null ? null : new Date(now + input.expiresInDays * DAY_MS),
  });
  if (!entry) throw new AppError(409, "ACCESS_ENTRY_EXISTS", "This person is already on the list");
  return entry;
}

export async function removeEntry(id: string): Promise<void> {
  if (!(await repository.remove(id))) throw new AppError(404, "ACCESS_ENTRY_NOT_FOUND", "No such entry");
}
