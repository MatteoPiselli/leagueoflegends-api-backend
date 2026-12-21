import { Schema, model } from "mongoose";

/**
 * Last good answer of an esport source, by key ("schedule:lec",
 * "standings:lck", "live", "league-ids"). Served when the source fails.
 */
const esportCacheSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    source: { type: String, required: true },
    data: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);

export interface EsportCacheDoc {
  key: string;
  source: string;
  data: unknown;
  updatedAt: Date;
}

export const EsportCacheModel = model("EsportCache", esportCacheSchema, "esport_cache");
