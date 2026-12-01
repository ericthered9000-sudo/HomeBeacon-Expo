import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { ThemeColors } from '../config/theme';
import { requestPasswordReset } from '../utils/auth';

// bob-hb-pwreset-001: forgot-password flow. The backend is enumeration-safe
// (same success shape whether or not the address belongs to an account), so
// this screen must never claim more than "sent if it exists".
// NOTE: rendered INSIDE AuthScreen's KeyboardAvoidingView + ScrollView (which
// already draws the app header), so this is a plain embedded View.
interface ForgotPasswordProps {
  colors?: ThemeColors;
  initialEmail?: string;
  onBackToLogin: () => void;
  onEnterCode: () => void;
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

export function ForgotPasswordScreen({
  colors = defaultColors,
  initialEmail = '',
  onBackToLogin,
  onEnterCode,
}: ForgotPasswordProps) {
  const [email, setEmail] = useState(initialEmail);
  const [isLoading, setIsLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const validateEmail = (value: string) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(value)) return 'Please enter a valid email address';
    return null;
  };

  const handleRequestReset = async () => {
    const emailError = validateEmail(email.trim());
    if (emailError) {
      Alert.alert('Invalid Email', emailError);
      return;
    }

    setIsLoading(true);
    try {
      const result = await requestPasswordReset(email.trim());
      if (!result.success) {
        throw new Error(result.error || 'Could not send reset request');
      }
      setSent(true);
    } catch (error: any) {
      Alert.alert('Request Failed', error.message || 'Please try again');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <View style={styles.card}>
      {sent ? (
            <>
              <Text style={[styles.checkIcon, { color: colors.success }]}>✉️</Text>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Check your email</Text>
              <Text style={[styles.explain, { color: colors.textSecondary }]}>
                If an account exists for that email, a reset link is on its way.
              </Text>
              <Text style={[styles.explain, { color: colors.textSecondary }]}>
                The code in it is valid for 60 minutes.
              </Text>

              <TouchableOpacity
                style={[styles.submitButton, { backgroundColor: colors.primary }]}
                onPress={onEnterCode}
              >
                <Text style={styles.submitButtonText}>I have a reset code</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.backLink}
                onPress={onBackToLogin}
              >
                <Text style={[styles.backLinkText, { color: colors.primary }]}>
                  Back to Login
                </Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Forgot your password?</Text>
              <Text style={[styles.explain, { color: colors.textSecondary }]}>
                Enter the email address on your account and we will send you a reset
                link with a code.
              </Text>

              <Text style={[styles.label, { color: colors.text }]}>Email</Text>
              <TextInput
                style={[styles.input, { borderColor: colors.border, color: colors.text }]}
                value={email}
                onChangeText={setEmail}
                placeholder="your@email.com"
                placeholderTextColor={colors.textSecondary}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!isLoading}
              />

              <TouchableOpacity
                style={[styles.submitButton, { backgroundColor: colors.primary }, isLoading && styles.submitButtonDisabled]}
                onPress={handleRequestReset}
                disabled={isLoading}
              >
                {isLoading ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text style={styles.submitButtonText}>Send reset link</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.backLink}
                onPress={onBackToLogin}
              >
                <Text style={[styles.backLinkText, { color: colors.primary }]}>
                  Back to Login
                </Text>
              </TouchableOpacity>
            </>
          )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 24,
  },
  checkIcon: {
    fontSize: 40,
    textAlign: 'center',
    marginBottom: 8,
  },
  cardTitle: {
    fontSize: 22,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 10,
  },
  explain: {
    fontSize: 16,
    lineHeight: 24,
    textAlign: 'center',
    marginBottom: 20,
  },
  label: {
    fontSize: 15,
    fontWeight: '500',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    fontSize: 17,
    marginBottom: 16,
    backgroundColor: '#ffffff',
  },
  submitButton: {
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginTop: 4,
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    color: 'white',
    fontSize: 17,
    fontWeight: '600',
  },
  backLink: {
    alignItems: 'center',
    marginTop: 16,
    padding: 8,
  },
  backLinkText: {
    fontSize: 15,
    fontWeight: '500',
  },
});
