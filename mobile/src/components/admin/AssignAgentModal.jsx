import React, { useEffect, useState } from "react";
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  History,
} from "lucide-react-native";
import { api } from "../../utils/api";
import { SelectField, SelectPickerModal } from "../SelectPickerModal";

const FACTOR_LABELS = [
  { key: "pickupProximity", label: "Pickup Proximity (30%)" },
  { key: "deliverySuccessRate", label: "Success Rate (25%)" },
  { key: "currentWorkload", label: "Workload (20%)" },
  { key: "customerRating", label: "Customer Rating (15%)" },
  { key: "onTimeDeliveryRate", label: "On-Time SLA (10%)" },
];

export default function AssignAgentModal({
  visible,
  order,
  onClose,
  onAssigned,
  theme,
  titlePrefix = "Assign Agent",
}) {
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [data, setData] = useState(null);
  const [selectedAgentId, setSelectedAgentId] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    if (!visible || !order?.id) return;

    let cancelled = false;
    setLoading(true);
    setErrorMessage("");
    setOverrideReason("");

    api
      .getAgentRecommendations(order.id)
      .then((res) => {
        if (!cancelled && res.success && res.data) {
          setData(res.data);
          setSelectedAgentId(
            res.data.recommendedAgent?.agentId
              ? String(res.data.recommendedAgent.agentId)
              : ""
          );
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMessage(err.message || "Failed to load recommendations.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [visible, order?.id]);

  if (!order) return null;

  const isDelivered = order.status === "DELIVERED";
  const hasActiveAssignment =
    !isDelivered &&
    Boolean(order.assignedAgentId) &&
    !["PENDING", "FAILED"].includes(order.status);

  const recommendations = data?.recommendations || [];
  const recommended = data?.recommendedAgent || null;
  const selectedEval =
    recommendations.find((r) => String(r.agentId) === String(selectedAgentId)) ||
    recommended;
  const assignmentHistory = data?.assignmentHistory || [];
  const ineligibleAgents = data?.ineligibleAgents || [];

  const submitAssignment = async (agentIdValue) => {
    setErrorMessage("");
    try {
      setSubmitting(true);
      const res = await api.assignAgent(order.id, agentIdValue, {
        override: hasActiveAssignment,
        overrideReason: overrideReason.trim(),
      });
      if (res.success) {
        onAssigned?.(res.data);
        onClose();
      }
    } catch (err) {
      setErrorMessage(err.message || "Error assigning delivery agent.");
    } finally {
      setSubmitting(false);
    }
  };

  const pickerOptions = recommendations.map((agent) => {
    const isSameActive = hasActiveAssignment && agent.isCurrentlyAssigned;
    const dist =
      agent.metrics.distanceKm !== null ? `${agent.metrics.distanceKm} km, ` : "";
    return {
      value: String(agent.agentId),
      label: `#${agent.rank} ${agent.firstName} ${agent.lastName} — ${agent.totalScore}/100 (${dist}${agent.metrics.activeOrdersCount} active)${
        isSameActive ? " [Assigned]" : ""
      }`,
      disabled: isSameActive,
    };
  });

  return (
    <Modal
      visible={Boolean(visible && order)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: theme.border }]}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              {titlePrefix} — {order.orderNumber}
            </Text>
            <TouchableOpacity onPress={onClose} disabled={submitting}>
              <Text style={{ fontSize: 16, color: theme.textMuted }}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={{ maxHeight: 460 }}
            contentContainerStyle={{ padding: 16, gap: 12 }}
          >
            {!!errorMessage && (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{errorMessage}</Text>
              </View>
            )}

            {isDelivered && (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>
                  Delivered orders cannot be reassigned. Use Override Status if the shipment status needs correction.
                </Text>
              </View>
            )}

            {hasActiveAssignment && (
              <View
                style={[
                  styles.warningBox,
                  { borderColor: theme.status?.PENDING?.dot || "#f59e0b" },
                ]}
              >
                <AlertTriangle
                  size={16}
                  color={theme.status?.PENDING?.dot || "#f59e0b"}
                />
                <Text style={[styles.warningText, { color: theme.textPrimary }]}>
                  Active Assignment Override: Currently assigned to{" "}
                  {order.assignedAgent
                    ? `${order.assignedAgent.firstName} ${order.assignedAgent.lastName}`
                    : `Agent #${order.assignedAgentId}`}
                  . Choose another driver to override.
                </Text>
              </View>
            )}

            {loading ? (
              <View style={{ paddingVertical: 28, alignItems: "center", gap: 8 }}>
                <ActivityIndicator size="small" color={theme.primary} />
                <Text style={{ fontSize: 12, color: theme.textMuted }}>
                  Evaluating eligible delivery agents...
                </Text>
              </View>
            ) : (
              <>
                {recommended ? (
                  <View
                    style={[
                      styles.recCard,
                      {
                        backgroundColor: theme.bgApp,
                        borderColor: theme.primary,
                      },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                        <Sparkles size={15} color={theme.primary} />
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: "800",
                            color: theme.primary,
                            flexShrink: 1,
                          }}
                        >
                          Recommended: {recommended.firstName} {recommended.lastName}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.scoreBadge,
                          { backgroundColor: theme.primaryLight },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: "800",
                            color: theme.primary,
                          }}
                        >
                          {recommended.totalScore} / 100
                        </Text>
                      </View>
                    </View>

                    <Text style={{ fontSize: 11, color: theme.textMuted }}>
                      {recommended.vehicleType} • {recommended.vehicleNumber}
                    </Text>

                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                      {recommended.selectionReasons?.map((reason, idx) => (
                        <View
                          key={idx}
                          style={[
                            styles.reasonChip,
                            {
                              backgroundColor: theme.bgCard,
                              borderColor: theme.border,
                            },
                          ]}
                        >
                          <CheckCircle2
                            size={11}
                            color={theme.status?.DELIVERED?.dot || "#16a34a"}
                          />
                          <Text
                            style={{
                              fontSize: 10,
                              color: theme.textSecondary,
                              fontWeight: "600",
                            }}
                          >
                            {reason}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : (
                  <View style={styles.errorBox}>
                    <Text style={styles.errorText}>
                      No eligible online delivery agents are currently available.
                    </Text>
                  </View>
                )}

                {recommendations.length > 0 && (
                  <SelectField
                    label="Select Agent (Ranked by Weighted Score)"
                    placeholder="-- Choose Eligible Agent --"
                    valueLabel={
                      selectedEval
                        ? `#${selectedEval.rank} ${selectedEval.firstName} ${selectedEval.lastName} (${selectedEval.totalScore}/100)`
                        : ""
                    }
                    onPress={() => setPickerOpen(true)}
                    theme={theme}
                  />
                )}

                {selectedEval?.breakdown && (
                  <View
                    style={[
                      styles.breakdownBox,
                      {
                        borderColor: theme.border,
                        backgroundColor: theme.bgApp,
                      },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "700",
                          color: theme.textPrimary,
                        }}
                      >
                        Score Breakdown: {selectedEval.firstName}{" "}
                        {selectedEval.lastName}
                      </Text>
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "800",
                          color: theme.primary,
                        }}
                      >
                        {selectedEval.totalScore} / 100
                      </Text>
                    </View>

                    {FACTOR_LABELS.map(({ key, label }) => {
                      const f = selectedEval.breakdown[key];
                      if (!f) return null;
                      const pct = Math.max(2, Math.min(100, Number(f.rawScore || 0)));
                      return (
                        <View key={key} style={{ gap: 3 }}>
                          <View style={styles.rowBetween}>
                            <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                              {label}
                            </Text>
                            <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                              <Text style={{ fontWeight: "700", color: theme.textPrimary }}>
                                {f.rawScore}/100
                              </Text>{" "}
                              (+{f.weightedPoints} pts)
                            </Text>
                          </View>
                          <View
                            style={[
                              styles.barTrack,
                              { backgroundColor: theme.border },
                            ]}
                          >
                            <View
                              style={[
                                styles.barFill,
                                {
                                  width: `${pct}%`,
                                  backgroundColor: theme.primary,
                                },
                              ]}
                            />
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}

                {hasActiveAssignment && (
                  <View style={{ gap: 6 }}>
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "600",
                        color: theme.textSecondary,
                      }}
                    >
                      Override Reason (Optional)
                    </Text>
                    <TextInput
                      style={[
                        styles.input,
                        {
                          backgroundColor: theme.bgApp,
                          borderColor: theme.border,
                          color: theme.textPrimary,
                        },
                      ]}
                      placeholder="e.g., Driver closer to pickup / workload rebalancing"
                      placeholderTextColor={theme.textMuted}
                      value={overrideReason}
                      onChangeText={setOverrideReason}
                    />
                  </View>
                )}

                {ineligibleAgents.length > 0 && (
                  <Text style={{ fontSize: 10, color: theme.textMuted }}>
                    Unavailable agents ({ineligibleAgents.length}):{" "}
                    {ineligibleAgents
                      .map((a) => `${a.firstName} ${a.lastName} (${a.reason})`)
                      .join(", ")}
                  </Text>
                )}

                {assignmentHistory.length > 0 && (
                  <View
                    style={{
                      borderTopWidth: 1,
                      borderTopColor: theme.border,
                      paddingTop: 10,
                      gap: 6,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <History size={13} color={theme.primary} />
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "800",
                          color: theme.textPrimary,
                        }}
                      >
                        Assignment History ({assignmentHistory.length})
                      </Text>
                    </View>
                    {assignmentHistory.map((h) => (
                      <View
                        key={h.id}
                        style={[
                          styles.historyRow,
                          {
                            backgroundColor: theme.bgApp,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 11, color: theme.textPrimary }}>
                          <Text style={{ fontWeight: "700" }}>{h.assignmentMode}</Text>{" "}
                          → {h.agent?.firstName} {h.agent?.lastName}
                          {h.score != null ? ` (${h.score}/100)` : ""}
                          {h.overrideReason ? ` — "${h.overrideReason}"` : ""}
                        </Text>
                        <Text style={{ fontSize: 10, color: theme.textMuted }}>
                          {new Date(h.createdAt).toLocaleString()}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </>
            )}
          </ScrollView>

          <View
            style={[
              styles.footer,
              {
                borderTopColor: theme.border,
                justifyContent: "space-between",
                flexWrap: "wrap",
              },
            ]}
          >
            <TouchableOpacity
              disabled={isDelivered || loading || submitting || !recommended}
              style={[
                styles.secondaryBtn,
                {
                  backgroundColor: theme.primaryLight,
                  borderColor: theme.border,
                  opacity: isDelivered || loading || submitting || !recommended ? 0.5 : 1,
                },
              ]}
              onPress={() => submitAssignment("auto")}
            >
              <Sparkles size={13} color={theme.primary} />
              <Text style={{ color: theme.primary, fontWeight: "700", fontSize: 11 }}>
                {submitting
                  ? "Assigning..."
                  : hasActiveAssignment
                  ? "Override w/ Top"
                  : "Auto-Assign"}
              </Text>
            </TouchableOpacity>

            <View style={{ flexDirection: "row", gap: 8 }}>
              <TouchableOpacity
                disabled={submitting}
                style={[
                  styles.secondaryBtn,
                  { backgroundColor: theme.bgApp, borderColor: theme.border },
                ]}
                onPress={onClose}
              >
                <Text
                  style={{
                    color: theme.textSecondary,
                    fontWeight: "600",
                    fontSize: 12,
                  }}
                >
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={isDelivered || loading || submitting || !selectedAgentId}
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: theme.primary,
                    opacity: isDelivered || loading || submitting || !selectedAgentId ? 0.5 : 1,
                  },
                ]}
                onPress={() => submitAssignment(Number(selectedAgentId))}
              >
                <Text
                  style={{
                    color: theme.textActiveItem,
                    fontWeight: "700",
                    fontSize: 12,
                  }}
                >
                  {hasActiveAssignment ? "Confirm Override" : "Assign Driver"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>

      <SelectPickerModal
        visible={pickerOpen}
        title="Ranked Delivery Agents"
        options={pickerOptions}
        selectedValue={selectedAgentId}
        onSelect={(v) => setSelectedAgentId(v)}
        onClose={() => setPickerOpen(false)}
        theme={theme}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    padding: 16,
  },
  card: {
    borderRadius: 10,
    borderWidth: 1,
    overflow: "hidden",
    maxHeight: "90%",
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: { fontSize: 15, fontWeight: "800", flexShrink: 1, marginRight: 8 },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  errorBox: {
    backgroundColor: "rgba(220,38,38,0.1)",
    borderRadius: 6,
    padding: 10,
    borderWidth: 1,
    borderColor: "rgba(220,38,38,0.3)",
  },
  errorText: { fontSize: 12, color: "#dc2626", fontWeight: "600" },
  warningBox: {
    backgroundColor: "rgba(245,158,11,0.1)",
    borderRadius: 6,
    padding: 10,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
  },
  warningText: { fontSize: 11, flex: 1, lineHeight: 16 },
  recCard: {
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    gap: 8,
  },
  scoreBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  reasonChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
  },
  breakdownBox: {
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    gap: 8,
  },
  barTrack: {
    height: 5,
    borderRadius: 3,
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
    borderRadius: 3,
  },
  input: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
  },
  historyRow: {
    padding: 8,
    borderRadius: 6,
    borderWidth: 1,
    gap: 2,
  },
  footer: {
    padding: 12,
    borderTopWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
  },
  primaryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
  },
});
