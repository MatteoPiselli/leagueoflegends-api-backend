import { Schema, model, type Types } from "mongoose";
import { ACCESS_TYPES } from "./access.types";

/** Invitation list: who may sign in besides the owner. */
const accessEntrySchema = new Schema(
  {
    type: { type: String, required: true, enum: ACCESS_TYPES },
    identifier: { type: String, required: true },
    label: { type: String, required: true },
    username: { type: String, default: null },
    avatarUrl: { type: String, default: null },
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
  username?: string | null;
  avatarUrl?: string | null;
  addedAt: Date;
  expiresAt: Date | null;
}

export const AccessEntryModel = model("AccessEntry", accessEntrySchema, "access_entries");

/** Discord accounts waiting for the owner's answer: one document per account. */
const accessRequestSchema = new Schema({
  identifier: { type: String, required: true, unique: true },
  username: { type: String, required: true },
  avatarUrl: { type: String, default: null },
  requestedAt: { type: Date, required: true },
});

export interface AccessRequestDoc {
  _id: Types.ObjectId;
  identifier: string;
  username: string;
  avatarUrl: string | null;
  requestedAt: Date;
}

export const AccessRequestModel = model("AccessRequest", accessRequestSchema, "access_requests");
