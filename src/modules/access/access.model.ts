import { Schema, model, type Types } from "mongoose";
import { ACCESS_TYPES } from "./access.types";

/** Invitation list: who may sign in besides the owner. */
const accessEntrySchema = new Schema(
  {
    type: { type: String, required: true, enum: ACCESS_TYPES },
    identifier: { type: String, required: true },
    label: { type: String, required: true },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: "addedAt", updatedAt: false } },
);
accessEntrySchema.index({ type: 1, identifier: 1 }, { unique: true });

export interface AccessEntryDoc {
  _id: Types.ObjectId;
  type: (typeof ACCESS_TYPES)[number];
  identifier: string;
  label: string;
  addedAt: Date;
  expiresAt: Date | null;
}

export const AccessEntryModel = model("AccessEntry", accessEntrySchema, "access_entries");
