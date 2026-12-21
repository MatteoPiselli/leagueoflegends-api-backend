import type { EsportSource } from "../../lib/esport/types";
import { type EsportCacheDoc, EsportCacheModel } from "./esport.model";

export interface CacheEntry<T> {
  source: EsportSource;
  data: T;
  updatedAt: Date;
}

export async function find<T>(key: string): Promise<CacheEntry<T> | null> {
  const doc = await EsportCacheModel.findOne({ key }).lean<EsportCacheDoc>().exec();
  return doc && { source: doc.source as EsportSource, data: doc.data as T, updatedAt: doc.updatedAt };
}

export async function save<T>(key: string, source: EsportSource, data: T): Promise<CacheEntry<T>> {
  const doc = await EsportCacheModel.findOneAndUpdate(
    { key },
    { $set: { source, data } },
    { upsert: true, returnDocument: "after" },
  )
    .lean<EsportCacheDoc>()
    .orFail()
    .exec();
  return { source, data, updatedAt: doc.updatedAt };
}
