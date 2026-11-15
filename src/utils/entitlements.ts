import { Tier } from '../lib/subscriptions';

/**
 * Return true if the user's subscription tier can access FamilyShift.
 * FamilyShift is a paid in-app upgrade included in the Family and Premium tiers.
 * Free tier users see an upsell instead of the hub.
 */
export function hasFamilyshiftAccess(tier?: Tier | string | null): boolean {
  const normalized = (tier ?? 'free').toLowerCase().trim();
  return normalized === 'family' || normalized === 'premium';
}

/**
 * Convenience helper to check whether a user has any paid subscription tier.
 */
export function isPaidTier(tier?: Tier | string | null): boolean {
  const normalized = (tier ?? 'free').toLowerCase().trim();
  return normalized === 'family' || normalized === 'premium';
}
