import { type EsportCacheDoc, EsportCacheModel } from "./esport.model";

export interface CacheEntry<T> {
  data: T;
  updatedAt: Date;
}

export async function find<T>(key: string): Promise<CacheEntry<T> | null> {
  const doc = await EsportCacheModel.findOne({ key }).lean<EsportCacheDoc>().exec();
  return doc && { data: doc.data as T, updatedAt: doc.updatedAt };
}

export async function save<T>(key: string, data: T): Promise<CacheEntry<T>> {
  const doc = await EsportCacheModel.findOneAndUpdate({ key }, { $set: { data } }, { upsert: true, returnDocument: "after" })
    .lean<EsportCacheDoc>()
    .orFail()
    .exec();
  return { data, updatedAt: doc.updatedAt };
}
