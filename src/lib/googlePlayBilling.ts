import {
  NativeEventEmitter,
  NativeModules,
  EmitterSubscription,
  Platform,
} from 'react-native';

const { GooglePlayBilling } = NativeModules;

/**
 * True when the Google Play Billing native module is not present or the
 * platform is not Android. Callers should use this to show a user-facing
 * notice instead of silently rendering dead purchase buttons.
 */
export const isBillingUnavailable: boolean =
  Platform.OS !== 'android' || !GooglePlayBilling;

if (isBillingUnavailable) {
  console.warn(
    '[GooglePlayBilling] Billing is unavailable on this platform/device — purchases are disabled'
  );
}

const emitter = GooglePlayBilling
  ? new NativeEventEmitter(GooglePlayBilling)
  : null;

export interface BillingProduct {
  productId: string;
  name: string;
  description: string;
  type: string;
  subscriptionOfferDetails?: BillingOffer[];
}

export interface BillingOffer {
  offerToken: string;
  basePlanId?: string;
  offerId?: string;
  pricingPhases: BillingPricingPhase[];
}

export interface BillingPricingPhase {
  formattedPrice: string;
  priceCurrencyCode: string;
  billingCycleCount: number;
  billingPeriod: string;
  recurrenceMode: number;
}

export interface BillingPurchase {
  orderId?: string;
  purchaseToken: string;
  productId?: string;
  productIds: string[];
  packageName: string;
  purchaseTime: number;
  isAcknowledged: boolean;
  isAutoRenewing: boolean;
  purchaseState: number;
}

export interface PurchaseUpdateEvent {
  responseCode: number;
  debugMessage?: string;
  purchases: BillingPurchase[];
}

/**
 * Initialize the Google Play Billing client.
 */
export async function initializeBilling(): Promise<boolean> {
  if (isBillingUnavailable) return false;
  return GooglePlayBilling.initialize();
}

/**
 * Query subscription product details from Google Play.
 */
export async function getProducts(productIds: string[]): Promise<BillingProduct[]> {
  if (isBillingUnavailable) return [];
  return GooglePlayBilling.getProducts(productIds);
}

/**
 * Launch the Google Play billing flow for a subscription.
 */
export async function purchaseProduct(
  productId: string,
  basePlanId?: string,
  offerToken?: string
): Promise<boolean> {
  if (isBillingUnavailable) return false;
  return GooglePlayBilling.purchase(productId, basePlanId ?? null, offerToken ?? null);
}

/**
 * Restore previous purchases and return them.
 */
export async function restorePurchases(): Promise<BillingPurchase[]> {
  if (isBillingUnavailable) return [];
  return GooglePlayBilling.restorePurchases();
}

/**
 * Get currently active (purchased) subscriptions.
 */
export async function getActivePurchases(): Promise<BillingPurchase[]> {
  if (isBillingUnavailable) return [];
  return GooglePlayBilling.getActivePurchases();
}

/**
 * Acknowledge a purchase server-side if needed.
 */
export async function acknowledgePurchase(purchaseToken: string): Promise<boolean> {
  if (isBillingUnavailable) return false;
  return GooglePlayBilling.acknowledgePurchase(purchaseToken);
}

/**
 * Subscribe to purchase updates from the Google Play UI.
 */
export function onPurchaseUpdated(
  callback: (event: PurchaseUpdateEvent) => void
): EmitterSubscription | null {
  if (!emitter) return null;
  return emitter.addListener('onPurchasesUpdated', callback);
}

/**
 * Check whether the device/OS can use Google Play Billing.
 */
export function isBillingAvailable(): boolean {
  return Platform.OS === 'android' && !!GooglePlayBilling;
}
