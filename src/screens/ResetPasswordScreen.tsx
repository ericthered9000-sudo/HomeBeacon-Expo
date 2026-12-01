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
import { resetPassword } from '../utils/auth';

// bob-hb-pwreset-001: sets the new password with the emailed single-use code.
// The code is delivered by email (the app has no deep-link scheme yet), so
// manual paste entry is the primary path. Same password policy as the
// registration screen, enforced again server-side.
// NOTE: rendered INSIDE AuthScreen's KeyboardAvoidingView + ScrollView (which
// already draws the app header), so this is a plain embedded View.
interface ResetPasswordProps {
  colors?: ThemeColors;
  initialToken?: string;
  onBackToLogin: () => void;
  onDone: () => void;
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

export function ResetPasswordScreen({
  colors = defaultColors,
  initialToken = '',
  onBackToLogin,
  onDone,
}: ResetPasswordProps) {
  const [resetCode, setResetCode] = useState(initialToken);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const validatePassword = (pass: string) => {
    if (pass.length < 12) return 'Password must be at least 12 characters';
    if (!/[A-Z]/.test(pass)) return 'Need at least one uppercase letter';
    if (!/[a-z]/.test(pass)) return 'Need at least one lowercase letter';
    if (!/[0-9]/.test(pass)) return 'Need at least one number';
    if (!/[^A-Za-z0-9]/.test(pass)) return 'Need at least one special character';
    return null;
  };

  const handleReset = async () => {
    if (!resetCode.trim()) {
      Alert.alert('Error', 'Please paste the reset code from your email');
      return;
    }

    const passwordError = validatePassword(password);
    if (passwordError) {
      Alert.alert('Invalid Password', passwordError);
      return;
    }

    if (password !== confirmPassword) {
      Alert.alert('Error', 'Passwords do not match');
      return;
    }

    setIsLoading(true);
    try {
      const result = await resetPassword(resetCode.trim(), password);
      if (!result.success) {
        throw new Error(result.error || 'Password reset failed');
      }
      setPassword('');
      setConfirmPassword('');
      Alert.alert(
        'Success',
        'Password updated. Sign in with your new password.',
        [{ text: 'OK', onPress: onDone }]
      );
    } catch (error: any) {
      Alert.alert('Reset Failed', error.message || 'Please try again');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={[styles.cardTitle, { color: colors.text }]}>Choose a new password</Text>
          <Text style={[styles.explain, { color: colors.textSecondary }]}>
            Paste the reset code from the email, then pick a new password.
          </Text>

          <Text style={[styles.label, { color: colors.text }]}>Reset code</Text>
          <TextInput
            style={[styles.input, styles.codeInput, { borderColor: colors.border, color: colors.text }]}
            value={resetCode}
            onChangeText={(value) => setResetCode(value.trim())}
            placeholder="Paste the code from the email"
            placeholderTextColor={colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!isLoading}
          />

          <Text style={[styles.label, { color: colors.text }]}>New password</Text>
          <View style={styles.passwordContainer}>
            <TextInput
              style={[
                styles.input,
                styles.passwordInput,
                { borderColor: colors.border, color: colors.text },
              ]}
              value={password}
              onChangeText={setPassword}
              placeholder="Enter new password"
              placeholderTextColor={colors.textSecondary}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="newPassword"
              editable={!isLoading}
            />
            <TouchableOpacity
              style={styles.showPasswordButton}
              onPress={() => setShowPassword(!showPassword)}
            >
              <Text style={[styles.showPasswordText, { color: colors.primary }]}>
                {showPassword ? 'Hide' : 'Show'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.passwordRequirements}>
            <Text style={styles.requirementsTitle}>Password Requirements:</Text>
            <Text style={styles.requirement}>• At least 12 characters</Text>
            <Text style={styles.requirement}>• One uppercase letter (A-Z)</Text>
            <Text style={styles.requirement}>• One lowercase letter (a-z)</Text>
            <Text style={styles.requirement}>• One number (0-9)</Text>
            <Text style={styles.requirement}>• One special character (!@#$%)</Text>
          </View>

          <Text style={[styles.label, { color: colors.text }]}>Confirm new password</Text>
          <TextInput
            style={[styles.input, { borderColor: colors.border, color: colors.text }]}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder="Confirm new password"
            placeholderTextColor={colors.textSecondary}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="newPassword"
            editable={!isLoading}
          />

          <TouchableOpacity
            style={[styles.submitButton, { backgroundColor: colors.primary }, isLoading && styles.submitButtonDisabled]}
            onPress={handleReset}
            disabled={isLoading}
          >
            {isLoading ? (
              <ActivityIndicator color="white" />
            ) : (
              <Text style={styles.submitButtonText}>Set new password</Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 24,
  },
  cardTitle: {
    fontSize: 22,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 8,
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
    marginTop: 4,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    fontSize: 17,
    marginBottom: 16,
    backgroundColor: '#ffffff',
  },
  codeInput: {
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  passwordContainer: {
    position: 'relative',
    marginBottom: 4,
  },
  passwordInput: {
    paddingRight: 80,
  },
  showPasswordButton: {
    position: 'absolute',
    right: 12,
    top: 18,
    padding: 4,
  },
  showPasswordText: {
    fontSize: 15,
    fontWeight: '500',
  },
  passwordRequirements: {
    backgroundColor: '#f1f5f9',
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
  },
  requirementsTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#657a85',
    marginBottom: 4,
  },
  requirement: {
    fontSize: 14,
    color: '#657a85',
    lineHeight: 20,
  },
  submitButton: {
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginTop: 8,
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
