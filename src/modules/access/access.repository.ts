import { mongo } from "mongoose";
import { type AccessEntryDoc, AccessEntryModel } from "./access.model";
import type { AccessEntry, AccessType } from "./access.types";

function toEntry(doc: AccessEntryDoc): AccessEntry {
  return {
    id: doc._id.toString(),
    type: doc.type,
    identifier: doc.identifier,
    label: doc.label,
    addedAt: doc.addedAt,
    expiresAt: doc.expiresAt,
  };
}

export async function find(type: AccessType, identifier: string): Promise<AccessEntry | null> {
  const doc = await AccessEntryModel.findOne({ type, identifier }).lean<AccessEntryDoc>().exec();
  return doc && toEntry(doc);
}

export async function list(): Promise<AccessEntry[]> {
  const docs = await AccessEntryModel.find().sort({ addedAt: -1 }).lean<AccessEntryDoc[]>().exec();
  return docs.map(toEntry);
}

/** Adds an entry; `null` when one already exists for this type and identifier. */
export async function add(entry: Omit<AccessEntry, "id" | "addedAt">): Promise<AccessEntry | null> {
  try {
    // A missing expiry falls back to the schema default, null (never expires).
    const doc = await AccessEntryModel.create({ ...entry, expiresAt: entry.expiresAt ?? undefined });
    return toEntry(doc.toObject<AccessEntryDoc>());
  } catch (error) {
    if (error instanceof mongo.MongoServerError && error.code === 11000) return null;
    throw error;
  }
}

/** True when an entry was removed. */
export async function remove(id: string): Promise<boolean> {
  const result = await AccessEntryModel.deleteOne({ _id: id }).exec();
  return result.deletedCount === 1;
}
