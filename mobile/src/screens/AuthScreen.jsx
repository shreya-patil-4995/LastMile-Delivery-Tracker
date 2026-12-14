import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Modal,
} from "react-native";
import { TrendingUp, Eye, EyeOff, Server } from "lucide-react-native";
import { api, getApiBaseUrl, setCustomApiBaseUrl } from "../utils/api";
import { getCurrentGpsCoordinates } from "../utils/location";

export default function AuthScreen({ theme, onLoginSuccess }) {
  const [authMode, setAuthMode] = useState("login"); // "login" | "activate"
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [activateEmail, setActivateEmail] = useState("");
  const [activatePassword, setActivatePassword] = useState("");
  const [activateConfirm, setActivateConfirm] = useState("");

  const [loginError, setLoginError] = useState("");
  const [activateSuccess, setActivateSuccess] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  // Optional backend URL config modal for physical devices / custom servers
  const [serverModalVisible, setServerModalVisible] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(getApiBaseUrl());
  const [currentApiUrl, setCurrentApiUrl] = useState(getApiBaseUrl());

  const handleLogin = async () => {
    setLoginError("");
    if (!loginEmail.trim() || !loginPassword) {
      setLoginError("Email and password are required.");
      return;
    }

    setLoginLoading(true);
    try {
      // Authenticate immediately without blocking 3s on GPS hardware
      const res = await api.login(loginEmail.trim(), loginPassword, null);
      if (res.success && ["ADMIN", "AGENT", "CUSTOMER"].includes(res.user?.role)) {
        await onLoginSuccess(res.token, res.user);
        if (res.user.role === "AGENT") {
          getCurrentGpsCoordinates()
            .then((coords) => {
              if (coords?.latitude != null && coords?.longitude != null) {
                return api.updateAgentLocation(coords.latitude, coords.longitude);
              }
              return null;
            })
            .catch(() => {});
        }
      } else {
        setLoginError("Access denied. Authorized role is required.");
      }
    } catch (err) {
      setLoginError(err.message || "Invalid credentials.");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleActivate = async () => {
    setLoginError("");
    setActivateSuccess("");

    if (!activateEmail.trim() || !activatePassword || !activateConfirm) {
      setLoginError("All fields are required.");
      return;
    }

    if (activatePassword.length < 6) {
      setLoginError("Password must be at least 6 characters.");
      return;
    }

    if (activatePassword !== activateConfirm) {
      setLoginError("Passwords do not match.");
      return;
    }

    setLoginLoading(true);
    try {
      const emailToSet = activateEmail.trim();
      const res = await api.activateAgent(emailToSet, activatePassword);
      if (res.success) {
        setActivateSuccess(res.message);
        setActivateEmail("");
        setActivatePassword("");
        setActivateConfirm("");
        setTimeout(() => {
          setAuthMode("login");
          setLoginEmail(emailToSet);
          setActivateSuccess("");
        }, 2500);
      }
    } catch (err) {
      setLoginError(err.message || "Activation failed.");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSaveServerUrl = async () => {
    const updated = await setCustomApiBaseUrl(serverUrlInput);
    setCurrentApiUrl(updated);
    setServerUrlInput(updated);
    setServerModalVisible(false);
  };

  return (
    <KeyboardAvoidingView
      style={[styles.page, { backgroundColor: theme.bgApp }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.bgCard,
              borderColor: theme.border,
            },
          ]}
        >
          {/* Header Logo & Title */}
          <View style={styles.header}>
            <View style={styles.logoRow}>
              <TrendingUp size={24} color={theme.primary} />
              <Text style={[styles.logoText, { color: theme.textSecondary }]}>
                LastMile Logistics
              </Text>
            </View>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              {authMode === "login" ? "Log In" : "Set Password"}
            </Text>
          </View>

          {!!loginError && (
            <View
              style={[
                styles.errorBox,
                {
                  backgroundColor: theme.status.FAILED.bg,
                  borderColor: "rgba(239, 68, 68, 0.15)",
                },
              ]}
            >
              <Text style={[styles.errorText, { color: theme.status.FAILED.text }]}>
                {loginError}
              </Text>
            </View>
          )}

          {!!activateSuccess && (
            <View
              style={[
                styles.successBox,
                {
                  backgroundColor: "rgba(16, 185, 129, 0.1)",
                  borderColor: theme.success,
                },
              ]}
            >
              <Text style={[styles.successText, { color: theme.success }]}>
                {activateSuccess}
              </Text>
            </View>
          )}

          {authMode === "login" ? (
            <View>
              <View style={styles.formGroup}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  Email Address
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.bgCard,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                    },
                  ]}
                  placeholder="e.g. customer@domain.com"
                  placeholderTextColor={theme.textMuted}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  value={loginEmail}
                  onChangeText={setLoginEmail}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  Password
                </Text>
                <View style={styles.passwordWrapper}>
                  <TextInput
                    style={[
                      styles.input,
                      styles.passwordInput,
                      {
                        backgroundColor: theme.bgCard,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      },
                    ]}
                    placeholder="Enter password"
                    placeholderTextColor={theme.textMuted}
                    secureTextEntry={!showPassword}
                    value={loginPassword}
                    onChangeText={setLoginPassword}
                  />
                  <TouchableOpacity
                    style={styles.eyeBtn}
                    onPress={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? (
                      <EyeOff size={18} color={theme.textMuted} />
                    ) : (
                      <Eye size={18} color={theme.textMuted} />
                    )}
                  </TouchableOpacity>
                </View>
              </View>

              <TouchableOpacity
                style={[
                  styles.submitBtn,
                  { backgroundColor: theme.primary, opacity: loginLoading ? 0.7 : 1 },
                ]}
                onPress={handleLogin}
                disabled={loginLoading}
                activeOpacity={0.85}
              >
                {loginLoading ? (
                  <View style={styles.btnInner}>
                    <ActivityIndicator size="small" color={theme.textActiveItem} />
                    <Text style={[styles.submitText, { color: theme.textActiveItem }]}>
                      Log In...
                    </Text>
                  </View>
                ) : (
                  <Text style={[styles.submitText, { color: theme.textActiveItem }]}>
                    Log In
                  </Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.linkWrap}
                onPress={() => {
                  setAuthMode("activate");
                  setLoginError("");
                }}
              >
                <Text style={[styles.linkText, { color: theme.primary }]}>
                  First time log in? Set password here
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View>
              <View style={styles.formGroup}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  Registered Email
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.bgCard,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                    },
                  ]}
                  placeholder="e.g. user@domain.com"
                  placeholderTextColor={theme.textMuted}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  value={activateEmail}
                  onChangeText={setActivateEmail}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  Create New Password
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.bgCard,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                    },
                  ]}
                  placeholder="Minimum 6 characters"
                  placeholderTextColor={theme.textMuted}
                  secureTextEntry
                  value={activatePassword}
                  onChangeText={setActivatePassword}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  Confirm New Password
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.bgCard,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                    },
                  ]}
                  placeholder="Re-enter password"
                  placeholderTextColor={theme.textMuted}
                  secureTextEntry
                  value={activateConfirm}
                  onChangeText={setActivateConfirm}
                />
              </View>

              <TouchableOpacity
                style={[
                  styles.submitBtn,
                  { backgroundColor: theme.primary, opacity: loginLoading ? 0.7 : 1 },
                ]}
                onPress={handleActivate}
                disabled={loginLoading}
                activeOpacity={0.85}
              >
                {loginLoading ? (
                  <View style={styles.btnInner}>
                    <ActivityIndicator size="small" color={theme.textActiveItem} />
                    <Text style={[styles.submitText, { color: theme.textActiveItem }]}>
                      Saving password...
                    </Text>
                  </View>
                ) : (
                  <Text style={[styles.submitText, { color: theme.textActiveItem }]}>
                    Set Password
                  </Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.linkWrap}
                onPress={() => {
                  setAuthMode("login");
                  setLoginError("");
                }}
              >
                <Text style={[styles.linkText, { color: theme.primary }]}>
                  Return to Log In
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Subtle Centralized Backend URL configurator */}
        <TouchableOpacity
          style={styles.serverBtn}
          onPress={() => {
            setServerUrlInput(getApiBaseUrl());
            setServerModalVisible(true);
          }}
        >
          <Server size={13} color={theme.textMuted} />
          <Text style={[styles.serverText, { color: theme.textMuted }]} numberOfLines={1}>
            Server: {currentApiUrl}
          </Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal
        visible={serverModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setServerModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Centralized Backend URL
            </Text>
            <Text style={[styles.modalHint, { color: theme.textMuted }]}>
              Enter your backend API URL (e.g. http://192.168.1.5:5000/api). Leave blank to use auto-detected host.
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: theme.bgApp,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                  marginBottom: 16,
                },
              ]}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="http://192.168.1.5:5000/api"
              placeholderTextColor={theme.textMuted}
              value={serverUrlInput}
              onChangeText={setServerUrlInput}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalBtn, { borderColor: theme.border, borderWidth: 1 }]}
                onPress={() => setServerModalVisible(false)}
              >
                <Text style={{ color: theme.textSecondary, fontWeight: "600", fontSize: 13 }}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: theme.primary }]}
                onPress={handleSaveServerUrl}
              >
                <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 13 }}>
                  Save URL
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 8,
    borderWidth: 1,
    padding: 28,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
  },
  header: {
    alignItems: "center",
    marginBottom: 24,
  },
  logoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  logoText: {
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  title: {
    fontSize: 30,
    fontWeight: "900",
    letterSpacing: -0.7,
    marginTop: 4,
  },
  errorBox: {
    padding: 12,
    borderRadius: 6,
    borderWidth: 1,
    marginBottom: 16,
  },
  errorText: {
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
  },
  successBox: {
    padding: 10,
    borderRadius: 4,
    borderWidth: 1,
    marginBottom: 16,
  },
  successText: {
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
  },
  formGroup: {
    marginBottom: 18,
  },
  label: {
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 8,
  },
  input: {
    width: "100%",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 4,
    borderWidth: 1,
    fontSize: 14,
  },
  passwordWrapper: {
    position: "relative",
    justifyContent: "center",
  },
  passwordInput: {
    paddingRight: 42,
  },
  eyeBtn: {
    position: "absolute",
    right: 12,
    padding: 4,
  },
  submitBtn: {
    width: "100%",
    height: 44,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  btnInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  submitText: {
    fontSize: 14,
    fontWeight: "700",
  },
  linkWrap: {
    marginTop: 16,
    alignItems: "center",
  },
  linkText: {
    fontSize: 12,
    fontWeight: "700",
    textDecorationLine: "underline",
  },
  serverBtn: {
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  serverText: {
    fontSize: 11,
    fontWeight: "500",
    maxWidth: 300,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 400,
    borderRadius: 8,
    borderWidth: 1,
    padding: 20,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: "800",
    marginBottom: 6,
  },
  modalHint: {
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 14,
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
  },
  modalBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 4,
  },
});
