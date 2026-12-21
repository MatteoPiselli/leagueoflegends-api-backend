export const ACCESS_TYPES = ["discord", "email"] as const;
export type AccessType = (typeof ACCESS_TYPES)[number];

/** How long an invitation lasts; `null` never expires. */
export const EXPIRY_DAYS = [7, 30, 90] as const;

export interface AccessEntry {
  id: string;
  type: AccessType;
  /** Discord user ID, or e-mail in lower case. */
  identifier: string;
  label: string;
  addedAt: Date;
  expiresAt: Date | null;
}

export interface AccessCheck {
  allowed: boolean;
  owner: boolean;
  /** When the access ends; `null` for the owner and for entries that never expire. */
  expiresAt: Date | null;
}
