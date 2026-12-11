import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from "react-native";
import { Check, ShieldAlert, CircleDollarSign } from "lucide-react-native";
import { api } from "../../utils/api";

export default function AdminCODModule({ theme }) {
  const [policy, setPolicy] = useState(null);
  const [codInput, setCodInput] = useState("50");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      setLoading(true);
      const res = await api.getAiPricingPolicy();
      if (res.success && res.data) {
        setPolicy(res.data);
        setCodInput(String(res.data.defaultCodCharge ?? 50));
      }
    } catch (err) {
      setErrorMessage(err.message || "Failed to load COD policy.");
    } finally {
      setLoading(false);
    }
  }

  const handleSaveCOD = async () => {
    setErrorMessage("");
    const parsedVal = Number(codInput);
    if (!Number.isFinite(parsedVal) || parsedVal < 0) {
      setErrorMessage("Please enter a valid non-negative number.");
      return;
    }

    try {
      setSaving(true);
      const res = await api.updateAiPricingPolicy({ defaultCodCharge: parsedVal });
      if (res.success && res.data) {
        setPolicy(res.data);
        setCodInput(String(res.data.defaultCodCharge));
        Alert.alert("Updated", "Global COD Surcharge saved in Automated Pricing Policy.");
      }
    } catch (err) {
      setErrorMessage(err.message || "Failed to update COD Charge.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: 16 }}>
      <View>
        <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>
          COD Surcharges Configuration
        </Text>
        <Text style={[styles.pageSub, { color: theme.textMuted }]}>
          Configure Cash on Delivery handling fees in the Automated Pricing Policy
        </Text>
      </View>

      <View style={[styles.statCard, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
        <Text style={{ fontSize: 11, color: theme.textMuted, fontWeight: "600" }}>
          Active Global COD Surcharge
        </Text>
        <Text style={{ fontSize: 24, fontWeight: "800", color: theme.primary, marginTop: 4 }}>
          ₹{Number(policy?.defaultCodCharge ?? codInput ?? 0).toFixed(2)}
        </Text>
        <Text style={{ fontSize: 10, color: theme.textMuted, marginTop: 4 }}>
          Applied automatically to Cash on Delivery orders (editable per order)
        </Text>
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 12 },
        ]}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <CircleDollarSign size={16} color={theme.primary} />
          <Text style={{ fontSize: 15, fontWeight: "700", color: theme.textPrimary }}>
            Update COD Surcharge (₹)
          </Text>
        </View>

        {!!errorMessage && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <ShieldAlert size={14} color={theme.status.FAILED.dot} />
            <Text style={{ color: theme.status.FAILED.dot, fontSize: 12, fontWeight: "600" }}>
              {errorMessage}
            </Text>
          </View>
        )}

        {loading ? (
          <View style={{ paddingVertical: 24, alignItems: "center" }}>
            <ActivityIndicator size="large" color={theme.primary} />
          </View>
        ) : (
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <TextInput
              style={[
                styles.input,
                { flex: 1, backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
              ]}
              keyboardType="decimal-pad"
              value={codInput}
              onChangeText={setCodInput}
            />
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
              onPress={handleSaveCOD}
              disabled={saving}
            >
              <Check size={14} color={theme.textActiveItem} />
              <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 12 }}>
                {saving ? "Saving..." : "Save"}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pageTitle: { fontSize: 22, fontWeight: "800", letterSpacing: -0.5 },
  pageSub: { fontSize: 12, marginTop: 2 },
  statCard: { padding: 14, borderRadius: 8, borderWidth: 1 },
  card: { padding: 16, borderRadius: 8, borderWidth: 1 },
  input: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 4, borderWidth: 1, fontSize: 13 },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 6,
  },
});
