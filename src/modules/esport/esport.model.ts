import { Schema, model } from "mongoose";

/** Last good answer of Leaguepedia, by key ("schedule:lec"), served when it fails; "failure" dates its last failure. */
const esportCacheSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    data: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);

export interface EsportCacheDoc {
  key: string;
  data: unknown;
  updatedAt: Date;
}

export const EsportCacheModel = model("EsportCache", esportCacheSchema, "esport_cache");
