import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  ActivityIndicator,
} from 'react-native';
import { ThemeColors } from '../config/theme';
import { API_URL } from '../config/api';
import { secureFetch } from '../utils/auth';

interface WeeklyReportScreenProps {
  colors: ThemeColors;
  onBack: () => void;
  userId: string;
}

interface WeeklyReport {
  id: string;
  startDate: string;
  endDate: string;
  wellnessScore: number;
  activitySummary: string;
  medicationAdherence: number;
  checkInCount: number;
  createdAt: string;
}

export function WeeklyReportScreen({ colors, onBack, userId }: WeeklyReportScreenProps) {
  const [reports, setReports] = useState<WeeklyReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchReports();
  }, [userId]);

  const fetchReports = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await secureFetch(API_URL + '/api/reports/' + userId, {
        credentials: 'include',
      });
      if (response.ok) {
        const data = await response.json();
        setReports(Array.isArray(data) ? data : data.reports || []);
      } else {
        setError('Unable to load reports');
      }
    } catch (err) {
      console.error('Failed to fetch reports:', err);
      setError('Could not connect to server');
    } finally {
      setLoading(false);
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 70) return colors.success;
    if (score >= 40) return colors.warning;
    return colors.error;
  };

  const getAdherenceColor = (pct: number) => {
    if (pct >= 80) return colors.success;
    if (pct >= 50) return colors.warning;
    return colors.error;
  };

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  const s = createStyles(colors);

  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <TouchableOpacity onPress={onBack} style={s.backButton}>
          <Text style={s.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={s.title}>Weekly Reports</Text>
        <View style={s.placeholder} />
      </View>

      {loading ? (
        <View style={s.centerContent}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={s.loadingText}>Loading reports...</Text>
        </View>
      ) : error ? (
        <View style={s.centerContent}>
          <Text style={[s.errorText, { color: colors.error }]}>{error}</Text>
          <TouchableOpacity onPress={fetchReports} style={[s.retryButton, { backgroundColor: colors.primary }]}>
            <Text style={s.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : reports.length === 0 ? (
        <View style={s.centerContent}>
          <Text style={{ fontSize: 48, marginBottom: 12 }}>📊</Text>
          <Text style={[s.emptyTitle, { color: colors.text }]}>No Reports Yet</Text>
          <Text style={[s.emptyText, { color: colors.textSecondary }]}>
            Weekly reports will appear here after your first week of check-ins.
          </Text>
        </View>
      ) : (
        <ScrollView style={s.scrollArea} contentContainerStyle={s.scrollContent}>
          {reports.map((report) => (
            <View key={report.id} style={[s.reportCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[s.reportDate, { color: colors.textSecondary }]}>
                {formatDate(report.startDate)} – {formatDate(report.endDate)}
              </Text>
              <View style={s.scoreRow}>
                <View style={s.scoreItem}>
                  <Text style={[s.scoreValue, { color: getScoreColor(report.wellnessScore) }]}>{report.wellnessScore}</Text>
                  <Text style={[s.scoreLabel, { color: colors.textSecondary }]}>Wellness</Text>
                </View>
                <View style={s.scoreItem}>
                  <Text style={[s.scoreValue, { color: getAdherenceColor(report.medicationAdherence) }]}>{report.medicationAdherence}%</Text>
                  <Text style={[s.scoreLabel, { color: colors.textSecondary }]}>Meds Taken</Text>
                </View>
                <View style={s.scoreItem}>
                  <Text style={[s.scoreValue, { color: colors.text }]}>{report.checkInCount}</Text>
                  <Text style={[s.scoreLabel, { color: colors.textSecondary }]}>Check-ins</Text>
                </View>
              </View>
              {report.activitySummary ? (
                <View style={[s.summaryBox, { backgroundColor: colors.background }]}>
                  <Text style={[s.summaryLabel, { color: colors.textSecondary }]}>Activity Summary</Text>
                  <Text style={[s.summaryText, { color: colors.text }]}>{report.activitySummary}</Text>
                </View>
              ) : null}
            </View>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border },
    backButton: { paddingVertical: 4, paddingRight: 12 },
    backText: { fontSize: 16, color: colors.primary, fontWeight: '600' },
    title: { fontSize: 18, fontWeight: '700', color: colors.text },
    placeholder: { width: 60 },
    centerContent: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
    loadingText: { marginTop: 12, color: colors.textSecondary, fontSize: 14 },
    errorText: { fontSize: 15, textAlign: 'center', marginBottom: 16 },
    retryButton: { paddingHorizontal: 24, paddingVertical: 10, borderRadius: 8 },
    retryText: { color: '#fff', fontWeight: '600', fontSize: 14 },
    emptyTitle: { fontSize: 20, fontWeight: '700', marginBottom: 8 },
    emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
    scrollArea: { flex: 1 },
    scrollContent: { padding: 16 },
    reportCard: { borderRadius: 14, padding: 18, marginBottom: 14, borderWidth: 1 },
    reportDate: { fontSize: 13, marginBottom: 14, fontWeight: '500' },
    scoreRow: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: 14 },
    scoreItem: { alignItems: 'center' },
    scoreValue: { fontSize: 28, fontWeight: '700' },
    scoreLabel: { fontSize: 11, marginTop: 2, textTransform: 'uppercase', letterSpacing: 1 },
    summaryBox: { borderRadius: 10, padding: 12 },
    summaryLabel: { fontSize: 12, fontWeight: '600', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
    summaryText: { fontSize: 14, lineHeight: 20 },
  });
