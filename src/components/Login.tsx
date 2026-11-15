import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Alert
} from 'react-native';
import { ThemeColors } from '../config/theme';

interface LoginProps {
  onLogin?: (email: string, password: string) => Promise<void>;
  onRegister?: (email: string, password: string, role: 'senior' | 'family') => Promise<void>;
  colors?: ThemeColors;
}

// Default colors (Serene theme)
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

export function Login({ onLogin, onRegister, colors = defaultColors }: LoginProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'senior' | 'family'>('senior');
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

  const handleSubmit = async () => {
    if (!email || !password) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    if (mode === 'register') {
      const error = validatePassword(password);
      if (error) {
        Alert.alert('Invalid Password', error);
        return;
      }
    }

    setIsLoading(true);
    try {
      if (mode === 'login' && onLogin) {
        await onLogin(email, password);
      } else if (mode === 'register' && onRegister) {
        await onRegister(email, password, role);
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Something went wrong');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={[styles.container, { backgroundColor: colors.surface }]}>
      <Text style={[styles.title, { color: colors.text }]}>Welcome to HomeBeacon</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Senior wellness monitoring made simple</Text>

      <View style={[styles.toggleContainer, { backgroundColor: colors.background }]}>
        <TouchableOpacity
          style={[styles.toggleButton, mode === 'login' && styles.toggleActive, mode === 'login' && { backgroundColor: colors.card }]}
          onPress={() => setMode('login')}
        >
          <Text style={[styles.toggleText, mode === 'login' && { color: colors.primary }]}>
            Login
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.toggleButton, mode === 'register' && styles.toggleActive, mode === 'register' && { backgroundColor: colors.card }]}
          onPress={() => setMode('register')}
        >
          <Text style={[styles.toggleText, mode === 'register' && { color: colors.primary }]}>
            Sign Up
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.form}>
        <Text style={[styles.label, { color: colors.text }]}>Email</Text>
        <TextInput
          style={[styles.input, { borderColor: colors.border, backgroundColor: colors.card }]}
          value={email}
          onChangeText={setEmail}
          placeholder="your@email.com"
          placeholderTextColor={colors.textSecondary}
          keyboardType="email-address"
          autoCapitalize="none"
          editable={!isLoading}
        />

        <Text style={[styles.label, { color: colors.text }]}>Password</Text>
        <View style={styles.passwordContainer}>
          <TextInput
            style={[styles.input, styles.passwordInput, { borderColor: colors.border, backgroundColor: colors.card }]}
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            placeholderTextColor={colors.textSecondary}
            secureTextEntry={!showPassword}
            editable={!isLoading}
          />
          {mode === 'register' && (
            <TouchableOpacity
              style={styles.showPasswordButton}
              onPress={() => setShowPassword(!showPassword)}
            >
              <Text style={[styles.showPasswordText, { color: colors.primary }]}>
                {showPassword ? 'Hide' : 'Show'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {mode === 'register' && (
          <>
            <Text style={[styles.label, { color: colors.text }]}>I am a:</Text>
            <View style={styles.roleContainer}>
              <TouchableOpacity
                style={[styles.roleButton, role === 'senior' && styles.roleActive, role === 'senior' && { borderColor: colors.primary, backgroundColor: colors.primaryLight + '20' }]}
                onPress={() => setRole('senior')}
              >
                <Text style={[styles.roleText, role === 'senior' && { color: colors.primary, fontWeight: '600' }]}>
                  👴 Senior
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.roleButton, role === 'family' && styles.roleActive, role === 'family' && { borderColor: colors.primary, backgroundColor: colors.primaryLight + '20' }]}
                onPress={() => setRole('family')}
              >
                <Text style={[styles.roleText, role === 'family' && { color: colors.primary, fontWeight: '600' }]}>
                  👨‍👩‍👧 Family Member
                </Text>
              </TouchableOpacity>
            </View>
          </>
        )}

        <TouchableOpacity
          style={[styles.submitButton, { backgroundColor: colors.primary }, isLoading && styles.submitButtonDisabled]}
          onPress={handleSubmit}
          disabled={isLoading}
        >
          {isLoading ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text style={styles.submitButtonText}>
              {mode === 'login' ? 'Login' : 'Create Account'}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 20,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    textAlign: 'center',
    marginTop: 40,
  },
  subtitle: {
    fontSize: 16,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 30,
  },
  toggleContainer: {
    flexDirection: 'row',
    marginBottom: 20,
    borderRadius: 12,
    padding: 4,
  },
  toggleButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  toggleActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  toggleText: {
    fontSize: 16,
    color: '#64748b',
    fontWeight: '500',
  },
  form: {
    gap: 16,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 4,
  },
  input: {
    borderWidth: 2,
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
  },
  passwordContainer: {
    position: 'relative',
  },
  passwordInput: {
    paddingRight: 80,
  },
  showPasswordButton: {
    position: 'absolute',
    right: 16,
    top: '50%',
    transform: [{ translateY: -12 }],
  },
  showPasswordText: {
    fontWeight: '600',
  },
  roleContainer: {
    flexDirection: 'row',
    gap: 12,
  },
  roleButton: {
    flex: 1,
    padding: 16,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
  },
  roleActive: {
    // Dynamic styles applied via props
  },
  roleText: {
    fontSize: 16,
    color: '#64748b',
  },
  submitButton: {
    padding: 18,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 20,
  },
  submitButtonDisabled: {
    opacity: 0.7,
  },
  submitButtonText: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
  },
});