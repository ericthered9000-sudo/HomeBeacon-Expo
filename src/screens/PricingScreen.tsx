import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_URL } from '../config/api';
import { ThemeColors } from '../config/theme';
import {
  initBilling,
  getSubscriptionStatus,
  purchaseSubscription,
  verifyPurchaseWithBackend,
  isBillingUnavailable,
  type Tier,
} from '../lib/subscriptions';

interface PricingScreenProps {
  user: any;
  onSubscriptionComplete: () => void;
  onSkip?: () => void;
  onClose?: () => void;
  colors?: ThemeColors;
}

// Default colors
const defaultColors: ThemeColors = {
  primary: '#006778',
  primaryLight: '#86d2e5',
  primaryDark: '#004e5c',
  secondary: '#4D626C',
  tertiary: '#5E799C',
  background: '#f5f5f5',
  surface: '#ffffff',
  card: '#ffffff',
  text: '#1a1a1a',
  textSecondary: '#657a85',
  border: '#e2e8f0',
  error: '#dc2626',
  success: '#22c55e',
  warning: '#f97316',
  sos: '#dc2626',
};

interface Plan {
  name: string;
  monthly: number;
  annual: number;
  max_seniors: number;
  max_family_members: number;
  features: string[];
}

export function PricingScreen({
  user,
  onSubscriptionComplete,
  onSkip,
  onClose,
  colors = defaultColors,
}: PricingScreenProps) {
  const insets = useSafeAreaInsets();
  const [billing, setBilling] = useState<'monthly' | 'annual'>('monthly');
  const [currentPlan, setCurrentPlan] = useState<string>('free');
  const [plans, setPlans] = useState<Record<string, Plan>>({});
  const [purchasing, setPurchasing] = useState(false);
  const [billingUnavailable, setBillingUnavailable] = useState(false);

  useEffect(() => {
    fetchPlans();
    fetchCurrentPlan();
    setBillingUnavailable(isBillingUnavailable);
    initBilling()
      .then((ok) => { if (!ok) setBillingUnavailable(true); })
      .catch(() => setBillingUnavailable(true));
  }, []);

  const fetchPlans = async () => {
    try {
      const response = await fetch(`${API_URL}/api/subscriptions/plans`);
      const data = await response.json();
      if (data.success) {
        const plansArray = Array.isArray(data.plans) ? data.plans : [];
        const normalized: Record<string, Plan> = Object.fromEntries(
          plansArray.map((p: any) => {
            const plan: Plan = {
              name: p.name || p.id,
              monthly: typeof p.price_monthly === 'number' ? p.price_monthly : p.monthly || 0,
              annual: typeof p.price_annual === 'number' ? p.price_annual : p.annual || 0,
              max_seniors: typeof p.max_seniors === 'number' ? p.max_seniors : 1,
              max_family_members: typeof p.max_family_members === 'number' ? p.max_family_members : 1,
              features: Array.isArray(p.features) ? p.features : [],
            };
            return [p.id, plan];
          })
        );
        setPlans(normalized);
      }
    } catch (error) {
      console.error('Failed to fetch plans:', error);
    }
  };

  const fetchCurrentPlan = async () => {
    try {
      const status = await getSubscriptionStatus();
      if (status && status.tier) {
        setCurrentPlan(status.tier);
      }
    } catch (error) {
      console.error('Failed to fetch current plan:', error);
    }
  };

  const handleSelectPlan = async (planName: string) => {
    if (planName === 'free') {
      onSubscriptionComplete();
      return;
    }

    setPurchasing(true);
    try {
      const packageId = billing === 'monthly' ? 'monthly' : 'annual';
      const tier = planName === 'premium' ? 'premium' : 'family';
      const purchaseSuccess = await purchaseSubscription(packageId, tier);

      if (!purchaseSuccess) {
        return;
      }

      const verification = await verifyPurchaseWithBackend();
      if (verification.success && verification.tier) {
        setCurrentPlan(verification.tier);
        Alert.alert('Success', `You are now on the ${verification.tier.charAt(0).toUpperCase() + verification.tier.slice(1)} plan!`);
        onSubscriptionComplete();
      } else {
        Alert.alert('Verification Pending', 'Your purchase is being verified. Please restart the app in a moment.');
        const status = await getSubscriptionStatus();
        if (status.tier !== 'free') {
          setCurrentPlan(status.tier);
          onSubscriptionComplete();
        }
      }
    } catch (error: any) {
      if (error.message?.includes(' cancelled') || error.message?.includes('canceled')) {
        return;
      }
      Alert.alert('Error', error.message || 'Failed to complete purchase');
    } finally {
      setPurchasing(false);
    }
  };

  const getPrice = (plan: Plan) => {
    if (plan.monthly === 0) return 'Free';
    return billing === 'monthly' ? `$${plan.monthly / 100}/mo` : `$${plan.annual / 100}/yr`;
  };

  const formatFeature = (feature: string) => {
    const featureMap: Record<string, string> = {
      'basic_wellness': 'Basic wellness monitoring',
      'daily_score': 'Daily wellness score',
      'email_support': 'Email support',
      'pattern_detection': 'Advanced pattern detection',
      'realtime_alerts': 'Real-time alerts',
      'priority_support': 'Priority support',
      'privacy_dashboard': 'Privacy dashboard',
      'health_integration': 'Health data integration',
      'smartwatch_support': 'Smartwatch support',
      'advanced_analytics': 'Advanced analytics',
      'custom_alerts': 'Custom alert thresholds',
    };
    return featureMap[feature] || feature;
  };

  const footerPaddingBottom = Math.max(insets.bottom + 12, 24);

  return (
    <View style={styles.wrapper}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          {onClose && (
            <View style={styles.closeRow}>
              <TouchableOpacity onPress={onClose} style={styles.closeButton}>
                <Text style={styles.closeText}>✕ Close</Text>
              </TouchableOpacity>
            </View>
          )}
          <Text style={styles.title}>Choose Your Plan</Text>
          <Text style={styles.subtitle}>
            Start free, upgrade anytime. All plans include a 14-day free trial.
          </Text>

          <View style={styles.billingToggle}>
            <TouchableOpacity
              style={[styles.toggleButton, billing === 'monthly' && styles.toggleActive]}
              onPress={() => setBilling('monthly')}
            >
              <Text style={[styles.toggleText, billing === 'monthly' && styles.toggleTextActive]}>
                Monthly
              </Text>
            </TouchableOpacity>
            <View style={styles.toggleSeparator}>
              <Text style={styles.toggleLabel}>or</Text>
            </View>
            <TouchableOpacity
              style={[styles.toggleButton, billing === 'annual' && styles.toggleActive]}
              onPress={() => setBilling('annual')}
            >
              <Text style={[styles.toggleText, billing === 'annual' && styles.toggleTextActive]}>
                Annual
              </Text>
              <View style={styles.saveBadge}>
                <Text style={styles.saveText}>Save 17%</Text>
              </View>
            </TouchableOpacity>
          </View>

          {billingUnavailable && (
            <View style={styles.unavailableBanner}>
              <Text style={styles.unavailableText}>
                Purchases unavailable on this device
              </Text>
            </View>
          )}
        </View>

        {Object.entries(plans).map(([key, plan]) => {
          const isCurrentPlan = currentPlan === key;
          const isPremium = key === 'premium';
          const isFree = key === 'free';

          return (
            <View
              key={key}
              style={[
                styles.card,
                isPremium && styles.cardHighlighted,
                isCurrentPlan && styles.cardCurrent,
                isFree && styles.cardFree,
              ]}
            >
              {isPremium && (
                <View style={styles.popularBadge}>
                  <Text style={styles.popularText}>Most Popular</Text>
                </View>
              )}

              {isFree && !isCurrentPlan && (
                <View style={styles.freeBadge}>
                  <Text style={styles.freeBadgeText}>START HERE - FREE</Text>
                </View>
              )}

              {isCurrentPlan && (
                <View style={styles.currentBadge}>
                  <Text style={styles.currentText}>Current Plan</Text>
                </View>
              )}

              <View style={styles.cardHeader}>
                <Text style={styles.cardName}>
                  {key.charAt(0).toUpperCase() + key.slice(1)}
                </Text>
                <View style={styles.priceContainer}>
                  <Text style={styles.priceAmount}>{getPrice(plan)}</Text>
                </View>
              </View>

              <View style={styles.cardLimits}>
                <View style={styles.limitItem}>
                  <Text style={styles.limitLabel}>Seniors</Text>
                  <Text style={styles.limitValue}>
                    {plan.max_seniors === -1 ? '∞' : plan.max_seniors}
                  </Text>
                </View>
                <View style={styles.limitDivider} />
                <View style={styles.limitItem}>
                  <Text style={styles.limitLabel}>Family</Text>
                  <Text style={styles.limitValue}>
                    {plan.max_family_members === -1 ? '∞' : plan.max_family_members}
                  </Text>
                </View>
              </View>

              <View style={styles.featuresList}>
                {plan.features.map((feature, idx) => (
                  <View key={idx} style={styles.featureItem}>
                    <Text style={styles.checkIcon}>✓</Text>
                    <Text style={styles.featureText}>{formatFeature(feature)}</Text>
                  </View>
                ))}
              </View>

              <TouchableOpacity
                style={[
                  styles.ctaButton,
                  isPremium ? styles.ctaPrimary : styles.ctaSecondary,
                  isCurrentPlan && styles.ctaCurrent,
                ]}
                onPress={() => handleSelectPlan(key)}
                disabled={purchasing || isCurrentPlan || (billingUnavailable && key !== 'free')}
              >
                {purchasing ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text style={[
                    styles.ctaText,
                    isPremium ? styles.ctaTextPrimary : styles.ctaTextSecondary,
                  ]}>
                    {isCurrentPlan ? 'Current' : key === 'free' ? 'Start Free - 1 senior, daily wellness check-in' : 'Subscribe'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          );
        })}

        <View style={styles.footer}>
          <Text style={styles.guarantee}>
            🔒 No credit card required for free tier. Cancel anytime.
          </Text>
        </View>
      </ScrollView>

      {/* Fixed footer: skip/continue or close. Never rendered inside the ScrollView. */}
      <View
        style={[
          styles.fixedFooter,
          {
            paddingBottom: footerPaddingBottom,
            minHeight: 64 + insets.bottom,
          },
        ]}
      >
        {onSkip && currentPlan === 'free' && (
          <TouchableOpacity onPress={onSkip} style={styles.continueFreeButton}>
            <Text style={styles.continueFreeText}>Continue with Free Plan</Text>
          </TouchableOpacity>
        )}
        {onClose && !onSkip && (
          <TouchableOpacity onPress={onClose} style={styles.continueFreeButton}>
            <Text style={styles.continueFreeText}>Close</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 24,
  },
  header: {
    paddingVertical: 24,
    paddingHorizontal: 8,
  },
  closeRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: 12,
  },
  closeButton: {
    padding: 8,
  },
  closeText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748b',
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1e293b',
    textAlign: 'center',
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 16,
    color: '#64748b',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 24,
  },
  billingToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'white',
    padding: 4,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  toggleButton: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
  },
  toggleActive: {
    backgroundColor: '#6366f1',
  },
  toggleText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#64748b',
  },
  toggleTextActive: {
    color: 'white',
  },
  toggleSeparator: {
    paddingHorizontal: 12,
  },
  toggleLabel: {
    fontSize: 14,
    color: '#94a3b8',
  },
  saveBadge: {
    backgroundColor: '#22c55e',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginTop: 4,
  },
  saveText: {
    fontSize: 11,
    fontWeight: '600',
    color: 'white',
  },
  card: {
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    position: 'relative',
  },
  cardHighlighted: {
    borderWidth: 2,
    borderColor: '#6366f1',
  },
  cardCurrent: {
    borderWidth: 2,
    borderColor: '#22c55e',
  },
  cardFree: {
    borderWidth: 2,
    borderColor: '#3b82f6',
  },
  popularBadge: {
    position: 'absolute',
    top: -12,
    left: '50%',
    marginLeft: -50,
    backgroundColor: '#6366f1',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 20,
  },
  popularText: {
    fontSize: 12,
    fontWeight: '600',
    color: 'white',
  },
  freeBadge: {
    position: 'absolute',
    top: -12,
    left: '50%',
    marginLeft: -58,
    backgroundColor: '#3b82f6',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
  },
  freeBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: 'white',
  },
  currentBadge: {
    position: 'absolute',
    top: -12,
    right: 16,
    backgroundColor: '#22c55e',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  currentText: {
    fontSize: 12,
    fontWeight: '600',
    color: 'white',
  },
  cardHeader: {
    marginBottom: 16,
  },
  cardName: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1e293b',
    marginBottom: 8,
  },
  priceContainer: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  priceAmount: {
    fontSize: 36,
    fontWeight: 'bold',
    color: '#1e293b',
  },
  cardLimits: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  limitItem: {
    flex: 1,
    alignItems: 'center',
  },
  limitDivider: {
    width: 1,
    height: 30,
    backgroundColor: '#e2e8f0',
    marginHorizontal: 12,
  },
  limitLabel: {
    fontSize: 13,
    color: '#64748b',
    marginBottom: 4,
  },
  limitValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1e293b',
  },
  featuresList: {
    marginBottom: 20,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  checkIcon: {
    fontSize: 16,
    color: '#22c55e',
    fontWeight: 'bold',
    marginRight: 10,
    marginTop: 2,
  },
  featureText: {
    flex: 1,
    fontSize: 14,
    color: '#1e293b',
    lineHeight: 20,
  },
  ctaButton: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  ctaPrimary: {
    backgroundColor: '#6366f1',
  },
  ctaSecondary: {
    backgroundColor: '#e2e8f0',
  },
  ctaCurrent: {
    backgroundColor: '#f1f5f9',
  },
  ctaText: {
    fontSize: 16,
    fontWeight: '600',
  },
  ctaTextPrimary: {
    color: 'white',
  },
  ctaTextSecondary: {
    color: '#1e293b',
  },
  footer: {
    paddingVertical: 8,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  guarantee: {
    fontSize: 14,
    color: '#64748b',
    textAlign: 'center',
    marginBottom: 12,
  },
  fixedFooter: {
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    paddingHorizontal: 16,
    paddingTop: 12,
    justifyContent: 'center',
    minHeight: 64,
  },
  continueFreeButton: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#3b82f6',
    backgroundColor: '#eff6ff',
    alignItems: 'center',
  },
  continueFreeText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#3b82f6',
  },
  unavailableBanner: {
    marginTop: 16,
    backgroundColor: '#fef3c7',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: '#f59e0b',
  },
  unavailableText: {
    fontSize: 14,
    color: '#92400e',
    textAlign: 'center',
    fontWeight: '600',
  },
});