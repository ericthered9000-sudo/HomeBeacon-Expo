import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import {
  checkEntitlement,
  initBilling,
  getCachedTier,
  cacheTier,
  FEATURES,
  type Tier,
} from '../lib/subscriptions';

// ──────────────────────────────────────────
// Type for feature flags
// ──────────────────────────────────────────

type FeatureKey = keyof typeof FEATURES.premium;

// ──────────────────────────────────────────
// SubscriptionGate Component
// ──────────────────────────────────────────

interface SubscriptionGateProps {
  /** The feature flag from FEATURES to gate behind */
  feature?: FeatureKey;
  /** Content to render if user has access */
  children: React.ReactNode;
  /** Optional fallback content when feature is locked */
  fallback?: React.ReactNode;
  /** Minimum tier required to unlock */
  requiresTier?: 'family' | 'premium';
  /** Callback when user taps upgrade */
  onUpgrade?: () => void;
}

export function SubscriptionGate({
  feature,
  children,
  fallback,
  requiresTier = 'premium',
  onUpgrade,
}: SubscriptionGateProps) {
  const [tier, setTier] = useState<Tier>('free');
  const [loading, setLoading] = useState(true);
  const [showPaywall, setShowPaywall] = useState(false);

  useEffect(() => {
    loadSubscription();
  }, []);

  const loadSubscription = async () => {
    try {
      await initBilling();
      const { tier: userTier } = await checkEntitlement();
      setTier(userTier);
      await cacheTier(userTier);
    } catch (err) {
      console.error('[SubscriptionGate] Error loading subscription:', err);
      // FAIL-CLOSED: stay on free tier on error
    } finally {
      setLoading(false);
    }
  };

  // Determine if user has access to this feature
  const hasAccess = useCallback(() => {
    if (requiresTier === 'family' && (tier === 'family' || tier === 'premium')) {
      return true;
    }
    if (requiresTier === 'premium' && tier === 'premium') {
      return true;
    }
    // Also check feature flag if provided
    if (feature) {
      const tierFeatures = FEATURES[tier];
      const featureValue = tierFeatures[feature];
      if (typeof featureValue === 'boolean') {
        return featureValue === true;
      }
    }
    return false;
  }, [tier, requiresTier, feature]);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="small" color="#6366f1" />
        <Text style={styles.loadingText}>Loading...</Text>
      </View>
    );
  }

  if (hasAccess()) {
    return <>{children}</>;
  }

  if (showPaywall) {
    return (
      <View style={styles.paywallContainer}>
        <View style={styles.paywallCard}>
          <Text style={styles.paywallIcon}>🔒</Text>
          <Text style={styles.paywallTitle}>Premium Feature</Text>
          <Text style={styles.paywallDescription}>
            This feature requires a{' '}
            <Text style={styles.paywallBold}>
              {requiresTier === 'premium' ? 'Premium' : 'Family'}
            </Text>{' '}
            subscription.
          </Text>
          <View style={styles.paywallFeaturesList}>
            <Text style={styles.paywallFeatureItem}>✅ Unlimited seniors & family members</Text>
            <Text style={styles.paywallFeatureItem}>✅ Smartwatch integration</Text>
            <Text style={styles.paywallFeatureItem}>✅ Caregiver coordination</Text>
            <Text style={styles.paywallFeatureItem}>✅ Advanced analytics</Text>
          </View>
          <TouchableOpacity
            style={styles.upgradeButton}
            onPress={() => onUpgrade?.()}
            activeOpacity={0.7}
          >
            <Text style={styles.upgradeButtonText}>Upgrade Now</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.dismissButton}
            onPress={() => setShowPaywall(false)}
            activeOpacity={0.7}
          >
            <Text style={styles.dismissButtonText}>Maybe Later</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // Show locked overlay with fallback
  return (
    <View style={styles.container}>
      {fallback && <View style={styles.fallbackWrapper}>{fallback}</View>}
      <TouchableOpacity
        style={styles.lockedOverlay}
        onPress={() => setShowPaywall(true)}
        activeOpacity={0.7}
      >
        <View style={styles.lockedContent}>
          <Text style={styles.lockedIcon}>🔒</Text>
          <Text style={styles.lockedLabel}>
            {requiresTier === 'premium' ? 'Premium' : 'Family'}
          </Text>
        </View>
      </TouchableOpacity>
    </View>
  );
}

// ──────────────────────────────────────────
// Styles
// ──────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    position: 'relative',
  },
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  loadingText: {
    marginLeft: 8,
    fontSize: 14,
    color: '#64748b',
  },
  fallbackWrapper: {
    opacity: 0.5,
  },
  lockedOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255,255,255,0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
  },
  lockedContent: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#6366f1',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  lockedIcon: {
    fontSize: 16,
    marginRight: 6,
  },
  lockedLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: 'white',
  },
  paywallContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#f8fafc',
  },
  paywallCard: {
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
    width: '100%',
    maxWidth: 400,
  },
  paywallIcon: {
    fontSize: 48,
    marginBottom: 8,
  },
  paywallTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1e293b',
    marginBottom: 8,
  },
  paywallDescription: {
    fontSize: 16,
    color: '#64748b',
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 24,
  },
  paywallBold: {
    fontWeight: '700',
    color: '#1e293b',
  },
  paywallFeaturesList: {
    alignSelf: 'flex-start',
    marginBottom: 24,
  },
  paywallFeatureItem: {
    fontSize: 14,
    color: '#334155',
    lineHeight: 24,
  },
  upgradeButton: {
    backgroundColor: '#6366f1',
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: 12,
    width: '100%',
    alignItems: 'center',
    marginBottom: 12,
  },
  upgradeButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: 'white',
  },
  dismissButton: {
    paddingVertical: 8,
  },
  dismissButtonText: {
    fontSize: 14,
    color: '#64748b',
  },
});