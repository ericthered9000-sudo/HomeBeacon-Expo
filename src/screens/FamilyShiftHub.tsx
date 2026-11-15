import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { ThemeColors } from '../config/theme';
import { hasFamilyshiftAccess } from '../utils/entitlements';
import { getSubscriptionStatus, Tier } from '../lib/subscriptions';

interface FamilyShiftHubProps {
  user: any;
  colors?: ThemeColors;
  onRequestUpgrade: () => void;
}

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

type ShiftTab = 'calendar' | 'tasks' | 'journal' | 'expenses';

export function FamilyShiftHub({ user, colors = defaultColors, onRequestUpgrade }: FamilyShiftHubProps) {
  const [activeTab, setActiveTab] = useState<ShiftTab>('calendar');
  const [tier, setTier] = useState<Tier | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const status = await getSubscriptionStatus();
        if (mounted) {
          setTier(status.tier);
        }
      } catch (error) {
        console.error('[FamilyShiftHub] Failed to load subscription status:', error);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
          Loading FamilyShift...
        </Text>
      </View>
    );
  }

  const hasAccess = hasFamilyshiftAccess(tier);

  if (!hasAccess) {
    return (
      <View style={[styles.upsellContainer, { backgroundColor: colors.background }]}>
        <View style={[styles.upsellCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.upsellIcon]}>👨‍👩‍👧‍👦</Text>
          <Text style={[styles.upsellTitle, { color: colors.text }]}>
            FamilyShift is a premium feature
          </Text>
          <Text style={[styles.upsellText, { color: colors.textSecondary }]}>
            Coordinate care schedules, tasks, journal notes, and expenses for your whole family.
            Upgrade to the Family or Premium plan to unlock FamilyShift.
          </Text>
          <TouchableOpacity
            style={[styles.upgradeButton, { backgroundColor: colors.primary }]}
            onPress={onRequestUpgrade}
          >
            <Text style={styles.upgradeButtonText}>Upgrade Now</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.tabBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {(['calendar', 'tasks', 'journal', 'expenses'] as ShiftTab[]).map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[
              styles.tabButton,
              activeTab === tab && { backgroundColor: colors.primaryLight + '40' },
            ]}
            onPress={() => setActiveTab(tab)}
          >
            <Text
              style={[
                styles.tabText,
                { color: activeTab === tab ? colors.primary : colors.textSecondary },
              ]}
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {activeTab === 'calendar' && (
          <View style={[styles.card, { backgroundColor: colors.card }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Shared Calendar</Text>
            <Text style={[styles.cardText, { color: colors.textSecondary }]}>
              Family care events and appointments will appear here.
            </Text>
          </View>
        )}

        {activeTab === 'tasks' && (
          <View style={[styles.card, { backgroundColor: colors.card }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Care Tasks</Text>
            <Text style={[styles.cardText, { color: colors.textSecondary }]}>
              Assign and track caregiving tasks across family members.
            </Text>
          </View>
        )}

        {activeTab === 'journal' && (
          <View style={[styles.card, { backgroundColor: colors.card }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Care Journal</Text>
            <Text style={[styles.cardText, { color: colors.textSecondary }]}>
              Keep notes about visits, moods, medications, and observations.
            </Text>
          </View>
        )}

        {activeTab === 'expenses' && (
          <View style={[styles.card, { backgroundColor: colors.card }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Care Expenses</Text>
            <Text style={[styles.cardText, { color: colors.textSecondary }]}>
              Track shared caregiving costs and reimbursements.
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
  },
  upsellContainer: {
    flex: 1,
    padding: 16,
    justifyContent: 'center',
  },
  upsellCard: {
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  upsellIcon: {
    fontSize: 48,
    marginBottom: 16,
  },
  upsellTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 12,
  },
  upsellText: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  upgradeButton: {
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 10,
    alignItems: 'center',
  },
  upgradeButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  tabBar: {
    flexDirection: 'row',
    padding: 4,
    borderBottomWidth: 1,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
  },
  content: {
    flex: 1,
  },
  card: {
    margin: 16,
    padding: 20,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  cardText: {
    fontSize: 14,
    lineHeight: 20,
  },
});
