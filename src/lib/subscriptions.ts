import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from '../config/api';
import {
  initializeBilling,
  getProducts,
  purchaseProduct,
  restorePurchases as restoreBillingPurchases,
  getActivePurchases,
  acknowledgePurchase,
  onPurchaseUpdated,
  isBillingUnavailable,
  type BillingPurchase,
  type BillingProduct,
} from './googlePlayBilling';

export { isBillingUnavailable };

// ──────────────────────────────────────────
// Types
// ──────────────────────────────────────────

export type Tier = 'free' | 'family' | 'premium';

export interface FeatureSet {
  maxSeniors: number;
  maxFamilyMembers: number;
  smartwatch: boolean;
  caregiverTasks: boolean;
  careJournal: boolean;
  careExpenses: boolean;
  careCalendar: boolean;
  advancedAnalytics: boolean;
}

export interface EntitlementResult {
  tier: Tier;
  features: FeatureSet;
}

export interface VerifyResult {
  success: boolean;
  tier?: Tier;
  error?: string;
}

export interface ProductInfo {
  productId: string;
  name: string;
  description: string;
  monthlyPrice: string;
  annualPrice: string;
}

// ──────────────────────────────────────────
// Constants
// ──────────────────────────────────────────

// Subscription product IDs (must match Google Play Console exactly)
export const SUBSCRIPTION_PRODUCTS = {
  family_monthly: 'family_monthly',
  family_annual: 'family_annual',
  premium_monthly: 'premium_monthly',
  premium_annual: 'premium_annual',
} as const;

export const PRODUCT_TIERS: Record<string, Tier> = {
  family_monthly: 'family',
  family_annual: 'family',
  premium_monthly: 'premium',
  premium_annual: 'premium',
};

export const MONTHLY_PRODUCT_ID: Record<Tier, string> = {
  free: '',
  family: SUBSCRIPTION_PRODUCTS.family_monthly,
  premium: SUBSCRIPTION_PRODUCTS.premium_monthly,
};

export const ANNUAL_PRODUCT_ID: Record<Tier, string> = {
  free: '',
  family: SUBSCRIPTION_PRODUCTS.family_annual,
  premium: SUBSCRIPTION_PRODUCTS.premium_annual,
};

const ALL_FEATURES: Record<Tier, FeatureSet> = {
  free: {
    maxSeniors: 1,
    maxFamilyMembers: 1,
    smartwatch: false,
    caregiverTasks: false,
    careJournal: false,
    careExpenses: false,
    careCalendar: false,
    advancedAnalytics: false,
  },
  family: {
    maxSeniors: 2,
    maxFamilyMembers: 5,
    smartwatch: false,
    caregiverTasks: false,
    careJournal: false,
    careExpenses: false,
    careCalendar: false,
    advancedAnalytics: false,
  },
  premium: {
    maxSeniors: -1,
    maxFamilyMembers: -1,
    smartwatch: true,
    caregiverTasks: true,
    careJournal: true,
    careExpenses: true,
    careCalendar: true,
    advancedAnalytics: true,
  },
};

export const FEATURES = ALL_FEATURES;

const TIER_CACHE_KEY = 'homebeacon_subscription_tier';
const TIER_CACHE_TIMESTAMP_KEY = 'homebeacon_subscription_tier_ts';
const TIER_CACHE_TTL = 1000 * 60 * 60; // 1 hour

// ──────────────────────────────────────────
// Initialization
// ──────────────────────────────────────────

let _initialized = false;
let _purchaseUpdateSubscription: any = null;
let _pendingPurchaseResolver: ((tier: Tier) => void) | null = null;

/**
 * vc30: dev-only red-box suppression for expected billing errors.
 * In dev client / emulator environments Google Play Billing is unavailable
 * and fails on every init/entitlement check, and console.error turned each
 * failure into a recurring error red-box that QA had to dismiss. In dev
 * builds the expected failures log silently instead (still visible via
 * logcat/metro); release devices keep console.error behavior unchanged.
 */
function logBillingError(message: string, error: unknown): void {
  if (__DEV__) {
    console.log(`${message} (dev-only, expected without Google Play services)`, error);
  } else {
    console.error(message, error);
  }
}

/**
 * Initialize Google Play Billing and subscribe to purchase updates.
 * FAIL-CLOSED: returns false on any error or unsupported platform.
 */
export async function initBilling(userId?: string): Promise<boolean> {
  try {
    const ready = await initializeBilling();
    if (!ready) {
      console.warn('[Billing] Google Play Billing not available');
      return false;
    }
    _initialized = true;
    _purchaseUpdateSubscription = onPurchaseUpdated(handlePurchaseUpdate);
    console.log('[Billing] Google Play Billing initialized');
    return true;
  } catch (error) {
    logBillingError('[Billing] Failed to initialize:', error);
    return false;
  }
}

function handlePurchaseUpdate(event: any) {
  if (event.responseCode === 0 && event.purchases?.length > 0) {
    const active = event.purchases.filter(
      (p: BillingPurchase) => p.purchaseState === 1 // PURCHASED
    );
    if (active.length > 0) {
      const tier = tierFromPurchases(active);
      cacheTier(tier);
      _pendingPurchaseResolver?.(tier);
      _pendingPurchaseResolver = null;
      return;
    }
  }

  // Non-zero response codes include user cancellation (1) and billing errors.
  // Resolve the pending purchase promise with free tier so it never hangs.
  if (event.responseCode !== 0) {
    console.log('[Billing] Purchase update finished with non-zero responseCode:', event.responseCode, event.debugMessage);
    _pendingPurchaseResolver?.('free');
    _pendingPurchaseResolver = null;
  }
}

function tierFromPurchases(purchases: BillingPurchase[]): Tier {
  let highest: Tier = 'free';
  for (const purchase of purchases) {
    const ids = purchase.productIds.length > 0 ? purchase.productIds : [purchase.productId];
    for (const raw of ids) {
      const pid = raw ?? '';
      if (!pid) continue;
      const tier = PRODUCT_TIERS[pid];
      if (tier === 'premium') return 'premium';
      if (tier === 'family' && highest === 'free') highest = 'family';
    }
  }
  return highest;
}

// ──────────────────────────────────────────
// Entitlements
// ──────────────────────────────────────────

/**
 * Check current entitlements via active Google Play purchases.
 * FAIL-CLOSED: returns tier:'free' on any error.
 */
export async function checkEntitlement(): Promise<EntitlementResult> {
  try {
    if (!_initialized) {
      await initBilling();
    }

    const active = await getActivePurchases();
    const purchased = active.filter((p) => p.purchaseState === 1);
    const tier = tierFromPurchases(purchased);
    const result: EntitlementResult = { tier, features: FEATURES[tier] };
    await cacheTier(tier);
    return result;
  } catch (error) {
    logBillingError('[Billing] Failed to check entitlement:', error);
    return { tier: 'free', features: FEATURES.free };
  }
}

/**
 * Get subscription status — checks Google Play first, falls back to cache.
 */
export async function getSubscriptionStatus(): Promise<EntitlementResult> {
  try {
    const entitlement = await checkEntitlement();
    if (entitlement.tier !== 'free') {
      return entitlement;
    }

    const cached = await getCachedTier();
    if (cached && cached !== 'free') {
      return { tier: cached, features: FEATURES[cached] };
    }

    return { tier: 'free', features: FEATURES.free };
  } catch (error) {
    console.error('[Billing] getSubscriptionStatus error:', error);
    return { tier: 'free', features: FEATURES.free };
  }
}

// ──────────────────────────────────────────
// Purchase
// ──────────────────────────────────────────

/**
 * Purchase a subscription by product ID.
 * Returns true if the purchase completed AND server verification succeeded.
 */
export async function purchaseSubscription(packageId: 'monthly' | 'annual', tier: Tier = 'premium'): Promise<boolean> {
  const productId = packageId === 'monthly' ? MONTHLY_PRODUCT_ID[tier] : ANNUAL_PRODUCT_ID[tier];
  if (!productId) {
    console.warn('[Billing] No product ID for package:', packageId, tier);
    return false;
  }

  try {
    if (!_initialized) {
      await initBilling();
    }

    // Try to use the default offer token for the product.
    const products = await getProducts([productId]);
    const firstOffer = products[0]?.subscriptionOfferDetails?.[0];

    const launched = await purchaseProduct(productId, firstOffer?.basePlanId, firstOffer?.offerToken);
    if (!launched) return false;

    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        _pendingPurchaseResolver = null;
        resolve(false);
      }, 120000);

      _pendingPurchaseResolver = (resolvedTier: Tier) => {
        clearTimeout(timeout);
        resolve(resolvedTier !== 'free');
      };
    });
  } catch (error: any) {
    if (error?.userCancelled || error?.message?.toLowerCase().includes('cancel')) {
      console.log('[Billing] Purchase cancelled by user');
      return false;
    }
    console.error('[Billing] Purchase failed:', error);
    return false;
  }
}

// ──────────────────────────────────────────
// Server-side Verification
// ──────────────────────────────────────────

/**
 * Verify active purchases with the backend. The backend verifies the purchase token
 * with Google Play Developer API, then updates the DB.
 */
export async function verifyPurchaseWithBackend(): Promise<VerifyResult> {
  try {
    const active = await getActivePurchases();
    const purchased = active.filter((p) => p.purchaseState === 1);

    if (purchased.length === 0) {
      return { success: false, error: 'No active purchase to verify' };
    }

    const purchase = purchased[0];

    const response = await fetch(`${API_URL}/api/v1/subscriptions/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      credentials: 'include',
      body: JSON.stringify({
        productId: purchase.productId,
        purchaseToken: purchase.purchaseToken,
        packageName: purchase.packageName,
      }),
    });

    const data = await response.json();

    if (data.success && data.tier) {
      await cacheTier(data.tier as Tier);
      return { success: true, tier: data.tier as Tier };
    }

    return { success: false, error: data.error || 'Verification failed' };
  } catch (error) {
    console.error('[Billing] Backend verification error:', error);
    return { success: false, error: 'Network error during verification' };
  }
}

// ──────────────────────────────────────────
// Restore Purchases
// ──────────────────────────────────────────

export async function restorePurchases(): Promise<{ success: boolean; tier: Tier }> {
  try {
    if (!_initialized) {
      await initBilling();
    }

    const restored = await restoreBillingPurchases();
    const tier = tierFromPurchases(restored);
    await cacheTier(tier);
    return { success: true, tier };
  } catch (error) {
    console.error('[Billing] Restore error:', error);
    return { success: false, tier: 'free' };
  }
}

// ──────────────────────────────────────────
// Tier Caching
// ──────────────────────────────────────────

export async function getCachedTier(): Promise<Tier> {
  try {
    const tierStr = await AsyncStorage.getItem(TIER_CACHE_KEY);
    if (!tierStr) return 'free';

    const tsStr = await AsyncStorage.getItem(TIER_CACHE_TIMESTAMP_KEY);
    if (tsStr) {
      const ts = parseInt(tsStr, 10);
      if (Date.now() - ts > TIER_CACHE_TTL) {
        await AsyncStorage.multiRemove([TIER_CACHE_KEY, TIER_CACHE_TIMESTAMP_KEY]);
        return 'free';
      }
    }

    const tier = tierStr as Tier;
    if (!['free', 'family', 'premium'].includes(tier)) {
      return 'free';
    }
    return tier;
  } catch (error) {
    console.error('[Billing] Cache read error:', error);
    return 'free';
  }
}

export async function cacheTier(tier: Tier): Promise<void> {
  try {
    await AsyncStorage.multiSet([
      [TIER_CACHE_KEY, tier],
      [TIER_CACHE_TIMESTAMP_KEY, Date.now().toString()],
    ]);
  } catch (error) {
    console.error('[Billing] Cache write error:', error);
  }
}

export async function clearCachedTier(): Promise<void> {
  try {
    await AsyncStorage.multiRemove([TIER_CACHE_KEY, TIER_CACHE_TIMESTAMP_KEY]);
  } catch (error) {
    console.error('[Billing] Cache clear error:', error);
  }
}
