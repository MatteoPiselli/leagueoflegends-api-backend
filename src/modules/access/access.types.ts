export const ACCESS_TYPES = ["discord", "email"] as const;
export type AccessType = (typeof ACCESS_TYPES)[number];

/** How long an invitation lasts; `null` never expires. */
export const EXPIRY_DAYS = [7, 30, 90] as const;
export type ExpiryDays = (typeof EXPIRY_DAYS)[number] | null;

/**
 * Any Discord account can ask for access, so the queue is capped: past this
 * number a new request is not stored.
 */
export const MAX_PENDING_REQUESTS = 50;

/** How Discord names a person. Shown to the owner; never used to grant access. */
export interface DiscordProfile {
  /** Discord `username` (unique at a given time), never the display name. */
  username: string;
  avatarUrl: string | null;
}

export interface AccessEntry {
  id: string;
  type: AccessType;
  /** Discord user ID, or e-mail in lower case. */
  identifier: string;
  label: string;
  /** Last Discord profile seen; `null` for e-mail entries, and for an entry added by hand until its first sign-in. */
  username: string | null;
  avatarUrl: string | null;
  addedAt: Date;
  expiresAt: Date | null;
}

export interface AccessCheck {
  allowed: boolean;
  owner: boolean;
  /** When the access ends; `null` for the owner and for entries that never expire. */
  expiresAt: Date | null;
}

/** A Discord account that signed in without being on the list. */
export interface AccessRequest extends DiscordProfile {
  id: string;
  /** Discord user ID. */
  identifier: string;
  requestedAt: Date;
}

export interface AccessRequestList {
  requests: AccessRequest[];
  /** True when the queue is at its cap: new accounts are being turned away. */
  full: boolean;
}
