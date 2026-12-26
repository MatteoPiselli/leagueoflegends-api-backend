import { mongo } from "mongoose";
import { type AccessEntryDoc, AccessEntryModel, type AccessRequestDoc, AccessRequestModel } from "./access.model";
import type { AccessEntry, AccessRequest, AccessType, DiscordProfile } from "./access.types";

function toEntry(doc: AccessEntryDoc): AccessEntry {
  return {
    id: doc._id.toString(),
    type: doc.type,
    identifier: doc.identifier,
    label: doc.label,
    // Entries written before these fields existed do not have them.
    username: doc.username ?? null,
    avatarUrl: doc.avatarUrl ?? null,
    addedAt: doc.addedAt,
    expiresAt: doc.expiresAt,
  };
}

function toRequest(doc: AccessRequestDoc): AccessRequest {
  return {
    id: doc._id.toString(),
    identifier: doc.identifier,
    username: doc.username,
    avatarUrl: doc.avatarUrl,
    requestedAt: doc.requestedAt,
  };
}

const isDuplicateKey = (error: unknown) => error instanceof mongo.MongoServerError && error.code === 11000;

export async function find(type: AccessType, identifier: string): Promise<AccessEntry | null> {
  const doc = await AccessEntryModel.findOne({ type, identifier }).lean<AccessEntryDoc>().exec();
  return doc && toEntry(doc);
}

export async function list(): Promise<AccessEntry[]> {
  const docs = await AccessEntryModel.find().sort({ addedAt: -1 }).lean<AccessEntryDoc[]>().exec();
  return docs.map(toEntry);
}

/** Adds an entry; `null` when one already exists for this type and identifier. */
export async function add(entry: Pick<AccessEntry, "type" | "identifier" | "label" | "expiresAt">): Promise<AccessEntry | null> {
  try {
    // A missing expiry falls back to the schema default, null (never expires).
    const doc = await AccessEntryModel.create({ ...entry, expiresAt: entry.expiresAt ?? undefined });
    return toEntry(doc.toObject<AccessEntryDoc>());
  } catch (error) {
    if (isDuplicateKey(error)) return null;
    throw error;
  }
}

/**
 * Gives a Discord account access until `expiresAt`. An entry that already
 * exists (an expired one, usually) is renewed and keeps its `addedAt`.
 */
export async function grantDiscord(
  identifier: string,
  profile: DiscordProfile,
  expiresAt: Date | null,
): Promise<AccessEntry> {
  const doc = await AccessEntryModel.findOneAndUpdate(
    { type: "discord", identifier },
    { $set: { label: profile.username, username: profile.username, avatarUrl: profile.avatarUrl, expiresAt } },
    { upsert: true, returnDocument: "after" },
  )
    .lean<AccessEntryDoc>()
    .orFail()
    .exec();
  return toEntry(doc);
}

/** Keeps the name and avatar of a Discord entry current; does nothing when there is no entry. */
export async function updateDiscordProfile(identifier: string, profile: DiscordProfile): Promise<void> {
  await AccessEntryModel.updateOne({ type: "discord", identifier }, { $set: profile }).exec();
}

/** True when an entry was removed. */
export async function remove(id: string): Promise<boolean> {
  const result = await AccessEntryModel.deleteOne({ _id: id }).exec();
  return result.deletedCount === 1;
}

export async function listRequests(): Promise<AccessRequest[]> {
  const docs = await AccessRequestModel.find().sort({ requestedAt: -1 }).lean<AccessRequestDoc[]>().exec();
  return docs.map(toRequest);
}

export async function findRequest(id: string): Promise<AccessRequest | null> {
  const doc = await AccessRequestModel.findById(id).lean<AccessRequestDoc>().exec();
  return doc && toRequest(doc);
}

export function countRequests(): Promise<number> {
  return AccessRequestModel.countDocuments().exec();
}

/** Refreshes the pending request of an account; false when it has none. */
export async function refreshRequest(identifier: string, profile: DiscordProfile, requestedAt: Date): Promise<boolean> {
  const result = await AccessRequestModel.updateOne({ identifier }, { $set: { ...profile, requestedAt } }).exec();
  return result.matchedCount === 1;
}

export async function createRequest(identifier: string, profile: DiscordProfile, requestedAt: Date): Promise<void> {
  try {
    await AccessRequestModel.create({ identifier, ...profile, requestedAt });
  } catch (error) {
    // Two sign-ins of the same account at once: the other one stored it.
    if (!isDuplicateKey(error)) throw error;
  }
}

/** True when a request was removed. */
export async function removeRequest(id: string): Promise<boolean> {
  const result = await AccessRequestModel.deleteOne({ _id: id }).exec();
  return result.deletedCount === 1;
}

export async function removeRequestOf(identifier: string): Promise<void> {
  await AccessRequestModel.deleteOne({ identifier }).exec();
}
