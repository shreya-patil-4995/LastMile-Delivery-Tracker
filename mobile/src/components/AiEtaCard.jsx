import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import {
  Clock,
  Navigation,
  RefreshCw,
  Sparkles,
  AlertTriangle,
} from "lucide-react-native";
import { api } from "../utils/api";

const formatClockTime = (iso) => {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

const formatSignedMinutes = (val) => {
  const num = Math.round(Number(val || 0));
  if (num > 0) return `+${num}m`;
  if (num < 0) return `${num}m`;
  return "0m";
};

export default function AiEtaCard({
  theme,
  eta = null,
  orderId = null,
  status = "",
  compact = false,
  title = "AI Delivery ETA Agent",
}) {
  const [fetchedEta, setFetchedEta] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadOrderEta = useCallback(
    async (refresh = false) => {
      if (!orderId) return;
      setLoading(true);
      setError("");
      try {
        const res = await api.getOrderEta(orderId, refresh);
        setFetchedEta(res?.data || null);
      } catch (err) {
        setError(err.message || "Unable to compute live AI ETA.");
      } finally {
        setLoading(false);
      }
    },
    [orderId]
  );

  useEffect(() => {
    if (eta) return;
    if (orderId) {
      loadOrderEta(false);
    } else {
      setFetchedEta(null);
    }
  }, [eta, orderId, status, loadOrderEta]);

  const data = eta || fetchedEta;

  if (!orderId && !data) return null;

  const colors = {
    bgApp: theme?.bgApp || "#F8FAFC",
    bgCard: theme?.bgCard || "#FFFFFF",
    border: theme?.border || "#E2E8F0",
    primary: theme?.primary || "#4F46E5",
    primaryLight: theme?.primaryLight || "#EEF2FF",
    textPrimary: theme?.textPrimary || "#0F172A",
    textSecondary: theme?.textSecondary || "#334155",
    textMuted: theme?.textMuted || "#64748B",
    error: theme?.status?.FAILED?.dot || "#EF4444",
  };

  if (loading && !data) {
    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.bgApp,
            borderColor: colors.border,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            padding: compact ? 10 : 12,
          },
        ]}
      >
        <ActivityIndicator size="small" color={colors.primary} />
        <Text style={{ fontSize: 11, color: colors.textMuted, fontWeight: "600" }}>
          Computing traffic-first multi-factor AI ETA...
        </Text>
      </View>
    );
  }

  if (error && !data) {
    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.bgApp,
            borderColor: colors.border,
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            padding: 10,
            gap: 8,
          },
        ]}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
          <AlertTriangle size={14} color={colors.error} />
          <Text style={{ fontSize: 11, color: colors.error, fontWeight: "600", flex: 1 }}>
            {error}
          </Text>
        </View>
        {orderId && (
          <TouchableOpacity
            onPress={() => loadOrderEta(true)}
            style={[
              styles.refreshBtn,
              { backgroundColor: colors.bgCard, borderColor: colors.border },
            ]}
          >
            <Text style={{ fontSize: 10, fontWeight: "700", color: colors.primary }}>
              Retry
            </Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }

  if (!data) return null;

  const isDelivered = data.mode === "DELIVERED";
  const breakdown = data.factorBreakdown;
  const telemetry = data.telemetry || {};
  const arrivalClock = formatClockTime(data.estimatedArrivalAt);
  const windowLabel =
    data.etaWindowMinutes && !isDelivered
      ? `${data.etaWindowMinutes.min}–${data.etaWindowMinutes.max} mins`
      : null;

  const modeLabel =
    data.mode === "DELIVERED"
      ? "DELIVERED"
      : data.mode === "GEMINI_AI_ETA"
      ? "GEMINI AI ETA"
      : "MULTI-FACTOR ETA";

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.bgApp,
          borderColor: colors.border,
          padding: compact ? 10 : 12,
          gap: compact ? 7 : 9,
        },
      ]}
    >
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <Sparkles size={14} color={colors.primary} />
          <Text
            style={{
              fontSize: compact ? 12 : 13,
              fontWeight: "800",
              color: colors.textPrimary,
            }}
          >
            {title}
          </Text>
          <View style={[styles.pill, { backgroundColor: colors.primaryLight }]}>
            <Text style={{ fontSize: 9, fontWeight: "800", color: colors.primary }}>
              {modeLabel}
            </Text>
          </View>
        </View>

        {orderId && (
          <TouchableOpacity
            disabled={loading}
            onPress={() => loadOrderEta(true)}
            style={[
              styles.refreshBtn,
              {
                backgroundColor: colors.bgCard,
                borderColor: colors.border,
                opacity: loading ? 0.6 : 1,
              },
            ]}
          >
            <RefreshCw size={11} color={colors.primary} />
            <Text style={{ fontSize: 10, fontWeight: "700", color: colors.primary }}>
              {loading ? "..." : "Refresh"}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Priority + Confidence pills */}
      <View style={styles.badgeRow}>
        <View
          style={[
            styles.pill,
            { backgroundColor: colors.bgCard, borderColor: colors.border, borderWidth: 1 },
          ]}
        >
          <Text style={{ fontSize: 10, fontWeight: "700", color: colors.textPrimary }}>
            #1 Traffic & Route: {data.trafficPriorityPct ?? 65}%
          </Text>
        </View>
        {!!data.confidence && (
          <View
            style={[
              styles.pill,
              { backgroundColor: colors.bgCard, borderColor: colors.border, borderWidth: 1 },
            ]}
          >
            <Text style={{ fontSize: 10, fontWeight: "700", color: colors.textMuted }}>
              {data.confidence} CONF
            </Text>
          </View>
        )}
      </View>

      {/* Main ETA Box */}
      <View
        style={[
          styles.heroBox,
          { backgroundColor: colors.bgCard, borderColor: colors.border },
        ]}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
          <Clock size={compact ? 18 : 20} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text
              style={{
                fontSize: compact ? 15 : 17,
                fontWeight: "900",
                color: colors.primary,
              }}
            >
              {data.formattedEta}
            </Text>
            <Text style={{ fontSize: 10, color: colors.textMuted, marginTop: 1 }}>
              {isDelivered
                ? `Completed at ${arrivalClock || "destination"}`
                : `Est. arrival ~${arrivalClock}${windowLabel ? ` (${windowLabel})` : ""}`}
            </Text>
          </View>
        </View>

        <View style={{ alignItems: "flex-end", maxWidth: "46%" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Navigation size={11} color={colors.primary} />
            <Text style={{ fontSize: 10, fontWeight: "700", color: colors.textSecondary }}>
              {telemetry.distanceKm != null ? `${telemetry.distanceKm} km` : "—"} •{" "}
              {telemetry.trafficLevel || "MODERATE"}
            </Text>
          </View>
          {!!telemetry.activeLegDescription && (
            <Text
              numberOfLines={2}
              style={{
                fontSize: 9,
                color: colors.textMuted,
                textAlign: "right",
                marginTop: 2,
              }}
            >
              {telemetry.activeLegDescription}
            </Text>
          )}
        </View>
      </View>

      {/* Multi-factor breakdown grid */}
      {breakdown && !isDelivered && (
        <View style={styles.grid}>
          <View
            style={[
              styles.factorCell,
              { backgroundColor: colors.bgCard, borderColor: colors.border },
            ]}
          >
            <Text style={{ fontSize: 9, color: colors.textMuted }}>Route & Traffic (#1)</Text>
            <Text style={{ fontSize: 11, fontWeight: "800", color: colors.primary }}>
              {breakdown.trafficAndRouteMinutes}m ({breakdown.baseRouteMinutes}+
              {breakdown.trafficDelayMinutes}m)
            </Text>
          </View>

          <View
            style={[
              styles.factorCell,
              { backgroundColor: colors.bgCard, borderColor: colors.border },
            ]}
          >
            <Text style={{ fontSize: 9, color: colors.textMuted }}>Avg Travel Time</Text>
            <Text style={{ fontSize: 11, fontWeight: "700", color: colors.textPrimary }}>
              {formatSignedMinutes(breakdown.averageTravelTimeAdjMinutes)}
            </Text>
          </View>

          <View
            style={[
              styles.factorCell,
              { backgroundColor: colors.bgCard, borderColor: colors.border },
            ]}
          >
            <Text style={{ fontSize: 9, color: colors.textMuted }}>Past Delivery Pace</Text>
            <Text style={{ fontSize: 11, fontWeight: "700", color: colors.textPrimary }}>
              {formatSignedMinutes(breakdown.previousDeliveryDurationAdjMinutes)}
            </Text>
          </View>

          <View
            style={[
              styles.factorCell,
              { backgroundColor: colors.bgCard, borderColor: colors.border },
            ]}
          >
            <Text style={{ fontSize: 9, color: colors.textMuted }}>Area-Specific Delays</Text>
            <Text style={{ fontSize: 11, fontWeight: "700", color: colors.textPrimary }}>
              {formatSignedMinutes(breakdown.areaDelayMinutes)}
            </Text>
          </View>

          <View
            style={[
              styles.factorCell,
              { backgroundColor: colors.bgCard, borderColor: colors.border },
            ]}
          >
            <Text style={{ fontSize: 9, color: colors.textMuted }}>
              Size & Wt ({telemetry.sizeCategory || "STANDARD"})
            </Text>
            <Text style={{ fontSize: 11, fontWeight: "700", color: colors.textPrimary }}>
              {formatSignedMinutes(breakdown.packageSizeWeightMinutes)}
              {telemetry.billableWeightKg != null ? ` (${telemetry.billableWeightKg}kg)` : ""}
            </Text>
          </View>

          <View
            style={[
              styles.factorCell,
              { backgroundColor: colors.bgCard, borderColor: colors.border },
            ]}
          >
            <Text style={{ fontSize: 9, color: colors.textMuted }}>Handling / COD / Queue</Text>
            <Text style={{ fontSize: 11, fontWeight: "700", color: colors.textPrimary }}>
              {formatSignedMinutes(breakdown.handlingAndOpsMinutes)}
            </Text>
          </View>
        </View>
      )}

      {/* Telemetry summary */}
      {telemetry.sampleOrdersAnalyzed != null && !isDelivered && (
        <Text style={{ fontSize: 10, color: colors.textMuted }}>
          IST: {telemetry.istTimeLabel || "Now"}
          {telemetry.isPeakHour ? " (Peak)" : ""} • History: {telemetry.sampleOrdersAnalyzed} orders
          {telemetry.fleetAvgDurationMinutes != null
            ? ` • Fleet Avg: ${telemetry.fleetAvgDurationMinutes}m`
            : ""}
          {telemetry.areaSampleCount > 0
            ? ` • Area Fail: ${telemetry.areaFailureRatePct}%`
            : ""}
        </Text>
      )}

      {!!data.reasoningSummary && (
        <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6 }}>
          <Text style={{ fontSize: 10, color: colors.textSecondary, fontStyle: "italic" }}>
            "{data.reasoningSummary}"
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 10,
    marginTop: 6,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  titleWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
    flex: 1,
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  refreshBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  heroBox: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  factorCell: {
    width: "48.8%",
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 1,
  },
});
