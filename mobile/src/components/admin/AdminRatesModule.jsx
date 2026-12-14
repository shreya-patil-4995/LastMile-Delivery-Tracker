import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Switch,
} from "react-native";
import { Sparkles, Sliders, RotateCcw, Play, Camera } from "lucide-react-native";
import { api } from "../../utils/api";
import { SelectField, SelectPickerModal } from "../SelectPickerModal";
import { OBJECT_TYPE_OPTIONS } from "../../utils/objectTypes";
import LiveCameraDimensionModal from "../LiveCameraDimensionModal";
import AiEtaCard from "../AiEtaCard";

export default function AdminRatesModule({
  theme,
  openCreateTrigger = false,
  onResetCreateTrigger,
}) {
  const [loading, setLoading] = useState(false);
  const [activePicker, setActivePicker] = useState(null);

  const [aiPolicy, setAiPolicy] = useState({
    enabled: true,
    model: "gemini-2.5-flash",
    baseRatePerKg: "10",
    b2bRatePerKg: "8",
    defaultCodCharge: "50",
    distanceRatePerKm: "6",
    trafficMaxSurgePct: "35",
    heavySizeHandlingFee: "45",
    fuelSurchargePct: "5",
    demandSurgeMaxPct: "20",
    minMultiplier: "0.85",
    maxMultiplier: "1.75",
    adminCustomInstructions: "",
  });
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [simForm, setSimForm] = useState({
    pickupAddress: "Pune Railway Station, Pune",
    dropAddress: "Bandra West, Mumbai",
    lengthCm: "45",
    widthCm: "35",
    heightCm: "25",
    actualWeight: "8",
    orderType: "B2C",
    objectType: "Other",
    paymentType: "PREPAID",
  });
  const [simResult, setSimResult] = useState(null);
  const [simulating, setSimulating] = useState(false);
  const [simError, setSimError] = useState("");
  const [cameraScannerOpen, setCameraScannerOpen] = useState(false);
  const [cameraVisionInfo, setCameraVisionInfo] = useState(null);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (openCreateTrigger && onResetCreateTrigger) {
      onResetCreateTrigger();
    }
  }, [openCreateTrigger]);

  const applyPolicyResponse = (data) => {
    setAiPolicy({
      enabled: !!data.enabled,
      model: data.model || "gemini-2.5-flash",
      baseRatePerKg: String(data.baseRatePerKg ?? 10),
      b2bRatePerKg: String(data.b2bRatePerKg ?? 8),
      defaultCodCharge: String(data.defaultCodCharge ?? 50),
      distanceRatePerKm: String(data.distanceRatePerKm ?? 6),
      trafficMaxSurgePct: String(data.trafficMaxSurgePct ?? 35),
      heavySizeHandlingFee: String(data.heavySizeHandlingFee ?? 45),
      fuelSurchargePct: String(data.fuelSurchargePct ?? 5),
      demandSurgeMaxPct: String(data.demandSurgeMaxPct ?? 20),
      minMultiplier: String(data.minMultiplier ?? 0.85),
      maxMultiplier: String(data.maxMultiplier ?? 1.75),
      adminCustomInstructions: data.adminCustomInstructions || "",
    });
  };

  async function loadData() {
    try {
      setLoading(true);
      const policyRes = await api.getAiPricingPolicy().catch(() => ({ success: false }));
      if (policyRes?.success && policyRes.data) {
        applyPolicyResponse(policyRes.data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  const handleSaveAiPolicy = async () => {
    try {
      setSavingPolicy(true);
      const res = await api.updateAiPricingPolicy({
        enabled: !!aiPolicy.enabled,
        model: aiPolicy.model,
        baseRatePerKg: Number(aiPolicy.baseRatePerKg || 10),
        b2bRatePerKg: Number(aiPolicy.b2bRatePerKg || 8),
        defaultCodCharge: Number(aiPolicy.defaultCodCharge || 0),
        distanceRatePerKm: Number(aiPolicy.distanceRatePerKm || 0),
        trafficMaxSurgePct: Number(aiPolicy.trafficMaxSurgePct || 0),
        heavySizeHandlingFee: Number(aiPolicy.heavySizeHandlingFee || 0),
        fuelSurchargePct: Number(aiPolicy.fuelSurchargePct || 0),
        demandSurgeMaxPct: Number(aiPolicy.demandSurgeMaxPct || 0),
        minMultiplier: Number(aiPolicy.minMultiplier || 0.85),
        maxMultiplier: Number(aiPolicy.maxMultiplier || 1.75),
        adminCustomInstructions: aiPolicy.adminCustomInstructions,
      });
      if (res.success && res.data) {
        applyPolicyResponse(res.data);
        Alert.alert("Saved", "Automated Pricing Policy updated.");
      }
    } catch (err) {
      Alert.alert("Error", err.message || "Failed to update automation policy.");
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleResetAiPolicy = () => {
    Alert.alert("Reset Automation Policy", "Restore factory defaults?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Reset",
        onPress: async () => {
          try {
            setSavingPolicy(true);
            const res = await api.resetAiPricingPolicy();
            if (res.success && res.data) {
              applyPolicyResponse(res.data);
            }
          } catch (err) {
            Alert.alert("Error", err.message || "Reset failed.");
          } finally {
            setSavingPolicy(false);
          }
        },
      },
    ]);
  };

  const handleRunSimulation = async () => {
    setSimError("");
    if (!simForm.pickupAddress.trim() || !simForm.dropAddress.trim()) {
      setSimError("Enter pickup and drop addresses.");
      return;
    }
    try {
      setSimulating(true);
      const res = await api.simulateAiPricing({
        pickupAddress: simForm.pickupAddress.trim(),
        dropAddress: simForm.dropAddress.trim(),
        lengthCm: Number(simForm.lengthCm || 35),
        widthCm: Number(simForm.widthCm || 25),
        heightCm: Number(simForm.heightCm || 20),
        actualWeight: Number(simForm.actualWeight || 5),
        orderType: simForm.orderType,
        objectType: simForm.objectType,
        paymentType: simForm.paymentType,
      });
      if (res.success) {
        setSimResult(res.data);
      }
    } catch (err) {
      setSimError(err.message || "Simulation failed.");
      setSimResult(null);
    } finally {
      setSimulating(false);
    }
  };

  const pickerConfig = (() => {
    if (activePicker === "aiModel") {
      return {
        title: "Select Engine Tier",
        options: [
          { value: "gemini-2.5-flash", label: "Standard Fast Engine (Recommended)" },
          { value: "gemini-flash-latest", label: "Balanced Dynamic Engine" },
          { value: "gemini-2.5-flash-lite", label: "Lightweight High-Speed Engine" },
          { value: "gemini-2.5-pro", label: "High-Precision Analysis Engine" },
        ],
        selectedValue: aiPolicy.model,
        onSelect: (v) => setAiPolicy({ ...aiPolicy, model: v }),
      };
    }
    if (activePicker === "simOrderType") {
      return {
        title: "Simulator Segment",
        options: [
          { value: "B2C", label: "B2C Retail" },
          { value: "B2B", label: "B2B Business" },
        ],
        selectedValue: simForm.orderType,
        onSelect: (v) => setSimForm({ ...simForm, orderType: v }),
      };
    }
    if (activePicker === "simPaymentType") {
      return {
        title: "Simulator Payment",
        options: [
          { value: "PREPAID", label: "Prepaid" },
          { value: "COD", label: "COD" },
        ],
        selectedValue: simForm.paymentType,
        onSelect: (v) => setSimForm({ ...simForm, paymentType: v }),
      };
    }
    if (activePicker === "simObjectType") {
      return {
        title: "Select Object Type",
        options: OBJECT_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
        selectedValue: simForm.objectType,
        onSelect: (v) => setSimForm({ ...simForm, objectType: v }),
      };
    }
    return null;
  })();

  const handleRateCardCameraDetected = (data) => {
    setCameraScannerOpen(false);
    setCameraVisionInfo(data);
    setSimForm((prev) => ({
      ...prev,
      lengthCm: String(data.lengthCm),
      widthCm: String(data.widthCm),
      heightCm: String(data.heightCm),
      actualWeight: String(data.estimatedWeightKg ?? prev.actualWeight),
      objectType: data.objectType || prev.objectType,
    }));
  };

  return (
    <View style={{ gap: 16 }}>
      <View style={styles.titleSection}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>
            Automated Pricing Engine
          </Text>
          <Text style={[styles.pageSub, { color: theme.textMuted }]}>
            Dynamic multi-factor shipment pricing automation — rule-based & telemetry-driven
          </Text>
        </View>
      </View>

      {loading ? (
        <View
          style={[
            styles.card,
            { backgroundColor: theme.bgCard, borderColor: theme.border, alignItems: "center", paddingVertical: 32 },
          ]}
        >
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      ) : (
        <View style={{ gap: 14 }}>
          {/* Editable Automation Policy Card */}
          <View
            style={[
              styles.card,
              { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 12 },
            ]}
          >
            <View style={styles.rowBetween}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                <Sliders size={16} color={theme.primary} />
                <Text style={{ fontSize: 15, fontWeight: "800", color: theme.textPrimary }}>
                  Dynamic Pricing Automation Policy
                </Text>
              </View>
              <Switch
                value={!!aiPolicy.enabled}
                onValueChange={(v) => setAiPolicy({ ...aiPolicy, enabled: v })}
                trackColor={{ false: theme.border, true: theme.primary }}
              />
            </View>

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>B2C Rate (₹/kg)</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]}
                  keyboardType="decimal-pad"
                  value={aiPolicy.baseRatePerKg}
                  onChangeText={(v) => setAiPolicy({ ...aiPolicy, baseRatePerKg: v })}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>B2B Rate (₹/kg)</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]}
                  keyboardType="decimal-pad"
                  value={aiPolicy.b2bRatePerKg}
                  onChangeText={(v) => setAiPolicy({ ...aiPolicy, b2bRatePerKg: v })}
                />
              </View>
            </View>

            <View>
              <Text style={[styles.label, { color: theme.textSecondary }]}>Default COD Fee (₹)</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]}
                keyboardType="decimal-pad"
                value={aiPolicy.defaultCodCharge}
                onChangeText={(v) => setAiPolicy({ ...aiPolicy, defaultCodCharge: v })}
              />
            </View>

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <SelectField
                  label="Automation Engine Tier"
                  valueLabel={
                    aiPolicy.model === "gemini-2.5-pro"
                      ? "High-Precision Analysis Engine"
                      : aiPolicy.model === "gemini-2.5-flash-lite"
                      ? "Lightweight High-Speed Engine"
                      : aiPolicy.model === "gemini-flash-latest"
                      ? "Balanced Dynamic Engine"
                      : "Standard Fast Engine"
                  }
                  onPress={() => setActivePicker("aiModel")}
                  theme={theme}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>Distance Rate (₹/km)</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]}
                  keyboardType="decimal-pad"
                  value={aiPolicy.distanceRatePerKm}
                  onChangeText={(v) => setAiPolicy({ ...aiPolicy, distanceRatePerKm: v })}
                />
              </View>
            </View>

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>Max Traffic Surge (%)</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]}
                  keyboardType="decimal-pad"
                  value={aiPolicy.trafficMaxSurgePct}
                  onChangeText={(v) => setAiPolicy({ ...aiPolicy, trafficMaxSurgePct: v })}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>Heavy Handling Fee (₹)</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]}
                  keyboardType="decimal-pad"
                  value={aiPolicy.heavySizeHandlingFee}
                  onChangeText={(v) => setAiPolicy({ ...aiPolicy, heavySizeHandlingFee: v })}
                />
              </View>
            </View>

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>Demand Surge Cap (%)</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]}
                  keyboardType="decimal-pad"
                  value={aiPolicy.demandSurgeMaxPct}
                  onChangeText={(v) => setAiPolicy({ ...aiPolicy, demandSurgeMaxPct: v })}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>Fuel & Ops (%)</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]}
                  keyboardType="decimal-pad"
                  value={aiPolicy.fuelSurchargePct}
                  onChangeText={(v) => setAiPolicy({ ...aiPolicy, fuelSurchargePct: v })}
                />
              </View>
            </View>

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>Min Multiplier</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]}
                  keyboardType="decimal-pad"
                  value={aiPolicy.minMultiplier}
                  onChangeText={(v) => setAiPolicy({ ...aiPolicy, minMultiplier: v })}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>Max Multiplier</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]}
                  keyboardType="decimal-pad"
                  value={aiPolicy.maxMultiplier}
                  onChangeText={(v) => setAiPolicy({ ...aiPolicy, maxMultiplier: v })}
                />
              </View>
            </View>

            <View>
              <Text style={[styles.label, { color: theme.textSecondary }]}>
                Custom Pricing Automation Rules
              </Text>
              <TextInput
                multiline
                numberOfLines={3}
                style={[styles.input, { minHeight: 68, textAlignVertical: "top", backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]}
                value={aiPolicy.adminCustomInstructions}
                onChangeText={(v) => setAiPolicy({ ...aiPolicy, adminCustomInstructions: v })}
                placeholder="Specify rules for how pricing adjusts for traffic, size, urgency..."
                placeholderTextColor={theme.textMuted}
              />
            </View>

            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 10 }}>
              <TouchableOpacity
                style={[styles.secondaryBtn, { backgroundColor: theme.bgApp, borderColor: theme.border, flexDirection: "row", alignItems: "center", gap: 6 }]}
                onPress={handleResetAiPolicy}
                disabled={savingPolicy}
              >
                <RotateCcw size={13} color={theme.textSecondary} />
                <Text style={{ color: theme.textSecondary, fontWeight: "600", fontSize: 12 }}>Reset</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                onPress={handleSaveAiPolicy}
                disabled={savingPolicy}
              >
                <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 12 }}>
                  {savingPolicy ? "Saving..." : "Save Policy"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Live Automated Simulator Card */}
          <View
            style={[
              styles.card,
              { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 12 },
            ]}
          >
            <View style={styles.rowBetween}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                <Sparkles size={16} color={theme.primary} />
                <Text style={{ fontSize: 15, fontWeight: "800", color: theme.textPrimary }}>
                  Live Automated Price Simulator
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.secondaryBtn, { paddingVertical: 6, paddingHorizontal: 10, borderColor: theme.border, backgroundColor: theme.bgApp, flexDirection: "row", alignItems: "center", gap: 4 }]}
                onPress={() => setCameraScannerOpen(true)}
              >
                <Camera size={13} color={theme.primary} />
                <Text style={{ fontSize: 11, fontWeight: "700", color: theme.primary }}>Scan</Text>
              </TouchableOpacity>
            </View>

            {cameraVisionInfo && (
              <View style={{ padding: 8, borderRadius: 6, backgroundColor: theme.bgApp, borderWidth: 1, borderColor: theme.border }}>
                <Text style={{ fontSize: 11, color: theme.textPrimary, fontWeight: "700" }}>
                  Scanned: {cameraVisionInfo.objectType} ({cameraVisionInfo.lengthCm}×{cameraVisionInfo.widthCm}×{cameraVisionInfo.heightCm} cm, {cameraVisionInfo.estimatedWeightKg} kg)
                </Text>
              </View>
            )}

            <LiveCameraDimensionModal
              visible={cameraScannerOpen}
              theme={theme}
              onClose={() => setCameraScannerOpen(false)}
              onDetected={handleRateCardCameraDetected}
            />

            <View style={{ gap: 10 }}>
              <View>
                <Text style={[styles.label, { color: theme.textSecondary }]}>Pickup Address</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]}
                  value={simForm.pickupAddress}
                  onChangeText={(v) => setSimForm({ ...simForm, pickupAddress: v })}
                  placeholder="Any pickup address or city"
                  placeholderTextColor={theme.textMuted}
                />
              </View>
              <View>
                <Text style={[styles.label, { color: theme.textSecondary }]}>Drop Address</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]}
                  value={simForm.dropAddress}
                  onChangeText={(v) => setSimForm({ ...simForm, dropAddress: v })}
                  placeholder="Any drop address or city"
                  placeholderTextColor={theme.textMuted}
                />
              </View>
            </View>

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>L × W × H (cm)</Text>
                <View style={{ flexDirection: "row", gap: 4 }}>
                  <TextInput style={[styles.input, { flex: 1, backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]} keyboardType="numeric" value={simForm.lengthCm} onChangeText={(v) => setSimForm({ ...simForm, lengthCm: v })} />
                  <TextInput style={[styles.input, { flex: 1, backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]} keyboardType="numeric" value={simForm.widthCm} onChangeText={(v) => setSimForm({ ...simForm, widthCm: v })} />
                  <TextInput style={[styles.input, { flex: 1, backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]} keyboardType="numeric" value={simForm.heightCm} onChangeText={(v) => setSimForm({ ...simForm, heightCm: v })} />
                </View>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>Weight (KG)</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]}
                  keyboardType="decimal-pad"
                  value={simForm.actualWeight}
                  onChangeText={(v) => setSimForm({ ...simForm, actualWeight: v })}
                />
              </View>
            </View>

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <SelectField
                  label="Segment"
                  valueLabel={simForm.orderType}
                  onPress={() => setActivePicker("simOrderType")}
                  theme={theme}
                />
              </View>
              <View style={{ flex: 1 }}>
                <SelectField
                  label="Payment"
                  valueLabel={simForm.paymentType}
                  onPress={() => setActivePicker("simPaymentType")}
                  theme={theme}
                />
              </View>
            </View>

            <SelectField
              label="Object Type (Category Base Price)"
              valueLabel={
                OBJECT_TYPE_OPTIONS.find((o) => o.value === simForm.objectType)?.label ||
                simForm.objectType
              }
              onPress={() => setActivePicker("simObjectType")}
              theme={theme}
            />

            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: theme.primary, justifyContent: "center" }]}
              onPress={handleRunSimulation}
              disabled={simulating}
            >
              <Play size={14} color={theme.textActiveItem} />
              <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 12 }}>
                {simulating ? "Calculating Quote..." : "Run Price Simulation"}
              </Text>
            </TouchableOpacity>

            {!!simError && (
              <View style={[styles.errBox, { backgroundColor: theme.status.FAILED.bg }]}>
                <Text style={{ color: theme.status.FAILED.text, fontSize: 12, fontWeight: "600" }}>
                  {simError}
                </Text>
              </View>
            )}

            {simResult && (
              <View style={[styles.rateCard, { backgroundColor: theme.bgApp, borderColor: theme.border }]}>
                <View style={styles.rowBetween}>
                  <Text style={{ fontSize: 11, fontWeight: "800", color: theme.primary }}>
                    {simResult.mode === "AUTOMATED_PRICING" ? "AUTOMATED" : simResult.mode} • {simResult.multiplierApplied}x
                  </Text>
                  <Text style={{ fontSize: 11, color: theme.textMuted }}>
                    {simResult.telemetry?.distanceKm} km • {simResult.telemetry?.trafficLevel} traffic
                  </Text>
                </View>
                <View style={styles.rowBetween}>
                  <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                    Cat ₹{Number(simResult.categoryBasePrice || 0).toFixed(0)} + Pred ₹{Number(simResult.predictedCost ?? simResult.baseDeliveryCharge).toFixed(2)} + Dist ₹{Number(simResult.distanceCharge || 0).toFixed(2)}
                  </Text>
                  <Text style={{ fontSize: 14, fontWeight: "800", color: theme.primary }}>
                    Final: ₹{Number(simResult.totalAmount).toFixed(2)}
                  </Text>
                </View>
                <Text style={{ fontSize: 11, color: theme.textSecondary, fontStyle: "italic" }}>
                  {simResult.reasoningSummary}
                </Text>
                {simResult.etaPrediction && (
                  <AiEtaCard
                    theme={theme}
                    eta={simResult.etaPrediction}
                    compact
                    title="Simulated AI Delivery ETA"
                  />
                )}
              </View>
            )}

            <View style={[styles.rateCard, { backgroundColor: theme.bgApp, borderColor: theme.border, marginTop: 4 }]}>
              <Text style={{ fontSize: 12, fontWeight: "800", color: theme.textPrimary }}>
                Object Type & Distance Rate Card
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                Distance: ₹30 minimum (first 1.5 km), then ₹20/km for additional km.
              </Text>
              <View style={{ gap: 4 }}>
                {OBJECT_TYPE_OPTIONS.map((opt) => (
                  <View key={opt.value} style={styles.rowBetween}>
                    <Text style={{ fontSize: 11, color: theme.textMuted }}>{opt.value}</Text>
                    <Text style={{ fontSize: 11, fontWeight: "700", color: theme.textPrimary }}>₹{opt.basePrice}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
        </View>
      )}

      {pickerConfig && (
        <SelectPickerModal
          visible={!!activePicker}
          title={pickerConfig.title}
          options={pickerConfig.options}
          selectedValue={pickerConfig.selectedValue}
          onSelect={pickerConfig.onSelect}
          onClose={() => setActivePicker(null)}
          theme={theme}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  titleSection: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
  },
  pageTitle: { fontSize: 22, fontWeight: "800", letterSpacing: -0.5 },
  pageSub: { fontSize: 12, marginTop: 2 },
  card: { padding: 16, borderRadius: 8, borderWidth: 1 },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 6,
  },
  secondaryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 6,
    borderWidth: 1,
  },
  rateCard: { padding: 14, borderRadius: 6, borderWidth: 1, gap: 8 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  row2: { flexDirection: "row", gap: 10 },
  label: { fontSize: 12, fontWeight: "700", marginBottom: 6 },
  input: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 4,
    borderWidth: 1,
    fontSize: 13,
  },
  errBox: { padding: 10, borderRadius: 4 },
});
