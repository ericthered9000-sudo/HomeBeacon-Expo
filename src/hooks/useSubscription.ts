import { useState, useEffect } from 'react';
import {
  initBilling,
  checkEntitlement,
  getCachedTier,
  cacheTier,
  FEATURES,
  type Tier,
} from '../lib/subscriptions';

type FeatureSet = (typeof FEATURES)['premium'];

export interface UseSubscriptionResult {
  tier: Tier;
  loading: boolean;
  features: FeatureSet;
  isPremium: boolean;
  isFamily: boolean;
  canAddSenior: boolean;
  canAddFamilyMember: boolean;
  refresh: () => Promise<void>;
}

export function useSubscription(): UseSubscriptionResult {
  const [tier, setTier] = useState<Tier>('free');
  const [loading, setLoading] = useState(true);
  const [features, setFeatures] = useState<FeatureSet>(FEATURES.free);

  useEffect(() => {
    loadSubscription();
  }, []);

  const loadSubscription = async () => {
    try {
      const cached = await getCachedTier();
      if (cached) {
        setTier(cached);
        setFeatures(FEATURES[cached]);
      }

      await initBilling();
      const result = await checkEntitlement();
      setTier(result.tier);
      setFeatures(result.features);
      await cacheTier(result.tier);
    } catch (err) {
      console.error('[useSubscription] Error:', err);
      setTier('free');
      setFeatures(FEATURES.free);
    } finally {
      setLoading(false);
    }
  };

  const refresh = async () => {
    setLoading(true);
    try {
      const result = await checkEntitlement();
      setTier(result.tier);
      setFeatures(result.features);
      await cacheTier(result.tier);
    } catch (err) {
      console.error('[useSubscription] Refresh error:', err);
    } finally {
      setLoading(false);
    }
  };

  return {
    tier,
    loading,
    features,
    isPremium: tier === 'premium',
    isFamily: tier === 'family' || tier === 'premium',
    canAddSenior: features.maxSeniors === -1 || features.maxSeniors > 0,
    canAddFamilyMember: features.maxFamilyMembers === -1 || features.maxFamilyMembers > 0,
    refresh,
  };
}
