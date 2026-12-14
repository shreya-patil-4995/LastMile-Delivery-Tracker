import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from "react-native";
import { User, Key } from "lucide-react-native";
import { api } from "../../utils/api";

export default function ProfileTab({
  theme,
  user,
  profile,
  onProfileUpdated,
}) {
  const [profileForm, setProfileForm] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    companyName: "",
    gstNumber: "",
  });
  const [editProfileMode, setEditProfileMode] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (profile) {
      setProfileForm({
        firstName: profile.firstName || "",
        lastName: profile.lastName || "",
        phone: profile.phone || "",
        companyName: profile.customerProfile?.companyName || "",
        gstNumber: profile.customerProfile?.gstNumber || "",
      });
    } else if (user) {
      setProfileForm((prev) => ({
        ...prev,
        firstName: user.firstName || "",
        lastName: user.lastName || "",
        phone: user.phone || prev.phone || "",
        companyName: user.customerProfile?.companyName || prev.companyName || "",
        gstNumber: user.customerProfile?.gstNumber || prev.gstNumber || "",
      }));
    }
  }, [profile, user]);

  const handleUpdateProfileSubmit = async () => {
    if (!profileForm.firstName.trim() || !profileForm.lastName.trim() || !profileForm.phone.trim()) {
      Alert.alert("Validation", "First name, last name, and phone are required.");
      return;
    }

    try {
      setSavingProfile(true);
      const res = await api.updateCustomer(user.id, profileForm);
      if (res.success) {
        setEditProfileMode(false);
        onProfileUpdated();
      }
    } catch (err) {
      Alert.alert("Update Failed", err.message || "Profile update failed.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePasswordSubmit = async () => {
    setPasswordError("");
    setPasswordMessage("");

    if (!passwordForm.currentPassword || !passwordForm.newPassword || !passwordForm.confirmPassword) {
      setPasswordError("All password fields are required.");
      return;
    }

    if (passwordForm.newPassword.length < 6) {
      setPasswordError("New password must be at least 6 characters.");
      return;
    }

    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError("Confirm password does not match.");
      return;
    }

    try {
      setSavingPassword(true);
      const res = await api.changePassword(
        passwordForm.currentPassword,
        passwordForm.newPassword
      );
      if (res.success) {
        setPasswordMessage("Password updated successfully!");
        setPasswordForm({
          currentPassword: "",
          newPassword: "",
          confirmPassword: "",
        });
      }
    } catch (err) {
      setPasswordError(err.message || "Password change failed.");
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <View style={{ gap: 20 }}>
      {/* Customer Profile Details Card */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.header}>
          <User size={18} color={theme.primary} />
          <Text style={[styles.title, { color: theme.primary }]}>
            Customer Profile Details
          </Text>
        </View>

        <View style={{ gap: 14 }}>
          <View style={styles.row2}>
            <View style={styles.col2}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>
                First Name
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: editProfileMode ? theme.bgCard : theme.bgApp,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                    opacity: editProfileMode ? 1 : 0.75,
                  },
                ]}
                editable={editProfileMode}
                value={profileForm.firstName}
                onChangeText={(v) => setProfileForm({ ...profileForm, firstName: v })}
              />
            </View>

            <View style={styles.col2}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>
                Last Name
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: editProfileMode ? theme.bgCard : theme.bgApp,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                    opacity: editProfileMode ? 1 : 0.75,
                  },
                ]}
                editable={editProfileMode}
                value={profileForm.lastName}
                onChangeText={(v) => setProfileForm({ ...profileForm, lastName: v })}
              />
            </View>
          </View>

          <View>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Email Address (Read-Only)
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: theme.bgApp,
                  borderColor: theme.border,
                  color: theme.textMuted,
                },
              ]}
              editable={false}
              value={profile?.email || user?.email || ""}
            />
          </View>

          <View>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Contact Phone
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: editProfileMode ? theme.bgCard : theme.bgApp,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                  opacity: editProfileMode ? 1 : 0.75,
                },
              ]}
              editable={editProfileMode}
              keyboardType="phone-pad"
              value={profileForm.phone}
              onChangeText={(v) => setProfileForm({ ...profileForm, phone: v })}
            />
          </View>

          <View style={styles.row2}>
            <View style={[styles.col2, { flex: 1.2 }]}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>
                Company Name
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: editProfileMode ? theme.bgCard : theme.bgApp,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                    opacity: editProfileMode ? 1 : 0.75,
                  },
                ]}
                editable={editProfileMode}
                value={profileForm.companyName}
                onChangeText={(v) =>
                  setProfileForm({ ...profileForm, companyName: v })
                }
              />
            </View>

            <View style={styles.col2}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>
                GST Identification
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: editProfileMode ? theme.bgCard : theme.bgApp,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                    opacity: editProfileMode ? 1 : 0.75,
                  },
                ]}
                editable={editProfileMode}
                value={profileForm.gstNumber}
                onChangeText={(v) => setProfileForm({ ...profileForm, gstNumber: v })}
              />
            </View>
          </View>

          <View style={styles.btnRow}>
            {editProfileMode ? (
              <>
                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                  onPress={handleUpdateProfileSubmit}
                  disabled={savingProfile}
                >
                  {savingProfile ? (
                    <ActivityIndicator size="small" color={theme.textActiveItem} />
                  ) : (
                    <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 13 }}>
                      Save Changes
                    </Text>
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.secondaryBtn,
                    { backgroundColor: theme.bgApp, borderColor: theme.border },
                  ]}
                  onPress={() => setEditProfileMode(false)}
                >
                  <Text style={{ color: theme.textSecondary, fontWeight: "600", fontSize: 13 }}>
                    Cancel
                  </Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                onPress={() => setEditProfileMode(true)}
              >
                <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 13 }}>
                  Edit Profile
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>

      {/* Update Account Security Password Card */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.header}>
          <Key size={18} color={theme.primary} />
          <Text style={[styles.title, { color: theme.primary }]}>
            Update Account Security Password
          </Text>
        </View>

        <View style={{ gap: 14 }}>
          {!!passwordError && (
            <View
              style={[
                styles.errorBox,
                {
                  backgroundColor: theme.status.FAILED.bg,
                  borderColor: "rgba(239, 68, 68, 0.15)",
                },
              ]}
            >
              <Text style={{ color: theme.status.FAILED.text, fontSize: 12, fontWeight: "600" }}>
                {passwordError}
              </Text>
            </View>
          )}

          {!!passwordMessage && (
            <View
              style={[
                styles.successBox,
                {
                  backgroundColor: "rgba(16, 185, 129, 0.1)",
                  borderColor: theme.success,
                },
              ]}
            >
              <Text
                style={{
                  color: theme.success,
                  fontSize: 12,
                  fontWeight: "600",
                  textAlign: "center",
                }}
              >
                {passwordMessage}
              </Text>
            </View>
          )}

          <View>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Current Password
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
              secureTextEntry
              value={passwordForm.currentPassword}
              onChangeText={(v) =>
                setPasswordForm({ ...passwordForm, currentPassword: v })
              }
            />
          </View>

          <View>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              New Password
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
              value={passwordForm.newPassword}
              onChangeText={(v) =>
                setPasswordForm({ ...passwordForm, newPassword: v })
              }
            />
          </View>

          <View>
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
              secureTextEntry
              value={passwordForm.confirmPassword}
              onChangeText={(v) =>
                setPasswordForm({ ...passwordForm, confirmPassword: v })
              }
            />
          </View>

          <TouchableOpacity
            style={[
              styles.fullBtn,
              { backgroundColor: theme.primary, opacity: savingPassword ? 0.7 : 1 },
            ]}
            onPress={handleChangePasswordSubmit}
            disabled={savingPassword}
          >
            {savingPassword ? (
              <ActivityIndicator size="small" color={theme.textActiveItem} />
            ) : (
              <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 13 }}>
                Update Security Password
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 18,
    borderRadius: 6,
    borderWidth: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 16,
  },
  title: {
    fontSize: 15,
    fontWeight: "800",
    flexShrink: 1,
  },
  row2: {
    flexDirection: "row",
    gap: 10,
  },
  col2: {
    flex: 1,
  },
  label: {
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 6,
  },
  input: {
    width: "100%",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 4,
    borderWidth: 1,
    fontSize: 13,
  },
  btnRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  primaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 5,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  fullBtn: {
    width: "100%",
    height: 40,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  errorBox: {
    padding: 10,
    borderRadius: 4,
    borderWidth: 1,
  },
  successBox: {
    padding: 10,
    borderRadius: 4,
    borderWidth: 1,
  },
});
