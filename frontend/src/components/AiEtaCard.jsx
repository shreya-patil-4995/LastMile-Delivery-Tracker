import React, { useEffect, useState, useCallback } from "react";
import { Clock, Navigation, RefreshCw, Sparkles, AlertTriangle } from "lucide-react";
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

  if (loading && !data) {
    return (
      <div
        style={{
          marginTop: compact ? "8px" : "12px",
          padding: compact ? "10px 12px" : "14px 16px",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius-md)",
          backgroundColor: "var(--bg-app)",
          fontSize: "0.75rem",
          color: "var(--text-muted)",
          display: "flex",
          alignItems: "center",
          gap: "8px",
        }}
      >
        <Clock size={15} className="text-primary" />
        <span>Computing traffic-first multi-factor AI ETA...</span>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div
        style={{
          marginTop: compact ? "8px" : "12px",
          padding: "10px 12px",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius-md)",
          backgroundColor: "var(--bg-app)",
          fontSize: "0.74rem",
          color: "var(--status-failed)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "8px",
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <AlertTriangle size={14} /> {error}
        </span>
        {orderId && (
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: "3px 8px", fontSize: "0.7rem" }}
            onClick={() => loadOrderEta(true)}
          >
            Retry
          </button>
        )}
      </div>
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
    <div
      style={{
        marginTop: compact ? "8px" : "12px",
        padding: compact ? "10px 12px" : "14px 16px",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius-md)",
        backgroundColor: "var(--bg-app)",
        display: "flex",
        flexDirection: "column",
        gap: compact ? "8px" : "10px",
      }}
    >
      {/* Header row */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
          <Sparkles size={15} className="text-primary" />
          <span style={{ fontSize: compact ? "0.75rem" : "0.8rem", fontWeight: "800", color: "var(--text-primary)" }}>
            {title}
          </span>
          <span
            style={{
              fontSize: "0.65rem",
              fontWeight: "800",
              padding: "2px 8px",
              borderRadius: "999px",
              backgroundColor: "var(--primary-light)",
              color: "var(--primary)",
            }}
          >
            {modeLabel}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
          <span
            style={{
              fontSize: "0.65rem",
              fontWeight: "700",
              padding: "2px 8px",
              borderRadius: "999px",
              backgroundColor: "var(--surface)",
              border: "1px solid var(--border)",
              color: "var(--text-primary)",
            }}
          >
            #1 Traffic & Route: {data.trafficPriorityPct ?? 65}%
          </span>
          {data.confidence && (
            <span
              style={{
                fontSize: "0.65rem",
                fontWeight: "700",
                padding: "2px 7px",
                borderRadius: "999px",
                backgroundColor: "var(--surface)",
                border: "1px solid var(--border)",
                color: "var(--text-muted)",
              }}
            >
              {data.confidence} CONF
            </span>
          )}
          {orderId && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={loading}
              onClick={() => loadOrderEta(true)}
              style={{ padding: "3px 8px", fontSize: "0.68rem", display: "inline-flex", alignItems: "center", gap: "4px" }}
              title="Recalculate live ETA"
            >
              <RefreshCw size={11} /> {loading ? "..." : "Refresh"}
            </button>
          )}
        </div>
      </div>

      {/* Main ETA summary */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          flexWrap: "wrap",
          padding: compact ? "8px 10px" : "10px 12px",
          borderRadius: "var(--radius-sm)",
          backgroundColor: "var(--surface)",
          border: "1px solid var(--border)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <Clock size={compact ? 18 : 22} className="text-primary" />
          <div>
            <div style={{ fontSize: compact ? "0.95rem" : "1.15rem", fontWeight: "900", color: "var(--primary)", lineHeight: 1.15 }}>
              {data.formattedEta}
            </div>
            <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: "2px" }}>
              {isDelivered
                ? `Completed at ${arrivalClock || "destination"}`
                : `Est. arrival ~${arrivalClock}${windowLabel ? ` (${windowLabel})` : ""}`}
            </div>
          </div>
        </div>

        <div style={{ fontSize: "0.7rem", color: "var(--text-secondary)", textAlign: "right" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "4px", fontWeight: "700" }}>
            <Navigation size={11} className="text-primary" />
            <span>
              {telemetry.distanceKm != null ? `${telemetry.distanceKm} km` : "—"} • {telemetry.trafficLevel || "MODERATE"} Traffic
            </span>
          </div>
          {telemetry.activeLegDescription && (
            <div style={{ fontSize: "0.66rem", color: "var(--text-muted)", marginTop: "2px" }}>
              {telemetry.activeLegDescription}
            </div>
          )}
        </div>
      </div>

      {/* Factor breakdown */}
      {breakdown && !isDelivered && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: compact ? "1fr 1fr" : "repeat(auto-fit, minmax(150px, 1fr))",
            gap: "6px",
            fontSize: "0.7rem",
          }}
        >
          <div style={{ padding: "6px 8px", borderRadius: "var(--radius-sm)", backgroundColor: "var(--surface)", border: "1px solid var(--border)" }}>
            <div style={{ color: "var(--text-muted)", fontSize: "0.64rem" }}>Route & Traffic (#1)</div>
            <div style={{ fontWeight: "800", color: "var(--primary)" }}>
              {breakdown.trafficAndRouteMinutes}m{" "}
              <span style={{ fontWeight: "500", color: "var(--text-muted)", fontSize: "0.64rem" }}>
                ({breakdown.baseRouteMinutes}m + {breakdown.trafficDelayMinutes}m delay)
              </span>
            </div>
          </div>

          <div style={{ padding: "6px 8px", borderRadius: "var(--radius-sm)", backgroundColor: "var(--surface)", border: "1px solid var(--border)" }}>
            <div style={{ color: "var(--text-muted)", fontSize: "0.64rem" }}>Avg Travel Time</div>
            <div style={{ fontWeight: "700" }}>{formatSignedMinutes(breakdown.averageTravelTimeAdjMinutes)}</div>
          </div>

          <div style={{ padding: "6px 8px", borderRadius: "var(--radius-sm)", backgroundColor: "var(--surface)", border: "1px solid var(--border)" }}>
            <div style={{ color: "var(--text-muted)", fontSize: "0.64rem" }}>Past Delivery Pace</div>
            <div style={{ fontWeight: "700" }}>{formatSignedMinutes(breakdown.previousDeliveryDurationAdjMinutes)}</div>
          </div>

          <div style={{ padding: "6px 8px", borderRadius: "var(--radius-sm)", backgroundColor: "var(--surface)", border: "1px solid var(--border)" }}>
            <div style={{ color: "var(--text-muted)", fontSize: "0.64rem" }}>Area-Specific Delays</div>
            <div style={{ fontWeight: "700" }}>{formatSignedMinutes(breakdown.areaDelayMinutes)}</div>
          </div>

          <div style={{ padding: "6px 8px", borderRadius: "var(--radius-sm)", backgroundColor: "var(--surface)", border: "1px solid var(--border)" }}>
            <div style={{ color: "var(--text-muted)", fontSize: "0.64rem" }}>Size & Weight ({telemetry.sizeCategory || "STANDARD"})</div>
            <div style={{ fontWeight: "700" }}>
              {formatSignedMinutes(breakdown.packageSizeWeightMinutes)}{" "}
              {telemetry.billableWeightKg != null && (
                <span style={{ fontWeight: "500", color: "var(--text-muted)", fontSize: "0.64rem" }}>
                  ({telemetry.billableWeightKg} kg)
                </span>
              )}
            </div>
          </div>

          <div style={{ padding: "6px 8px", borderRadius: "var(--radius-sm)", backgroundColor: "var(--surface)", border: "1px solid var(--border)" }}>
            <div style={{ color: "var(--text-muted)", fontSize: "0.64rem" }}>Handling / COD / Queue</div>
            <div style={{ fontWeight: "700" }}>{formatSignedMinutes(breakdown.handlingAndOpsMinutes)}</div>
          </div>
        </div>
      )}

      {/* Telemetry pills & reasoning */}
      {telemetry.sampleOrdersAnalyzed != null && !isDelivered && (
        <div style={{ fontSize: "0.67rem", color: "var(--text-muted)", display: "flex", flexWrap: "wrap", gap: "8px" }}>
          <span>IST: <strong>{telemetry.istTimeLabel || "Now"}</strong>{telemetry.isPeakHour ? " (Peak)" : ""}</span>
          <span>• History: <strong>{telemetry.sampleOrdersAnalyzed} orders</strong></span>
          {telemetry.fleetAvgDurationMinutes != null && (
            <span>• Fleet Avg: <strong>{telemetry.fleetAvgDurationMinutes}m</strong></span>
          )}
          {telemetry.areaSampleCount > 0 && (
            <span>• Drop Area Fail Rate: <strong>{telemetry.areaFailureRatePct}%</strong></span>
          )}
          {telemetry.agentAvgDurationMinutes != null && (
            <span>• Courier Avg: <strong>{telemetry.agentAvgDurationMinutes}m</strong></span>
          )}
        </div>
      )}

      {data.reasoningSummary && (
        <div style={{ fontSize: "0.72rem", color: "var(--text-secondary)", fontStyle: "italic", borderTop: "1px solid var(--border)", paddingTop: "6px" }}>
          "{data.reasoningSummary}"
        </div>
      )}
    </div>
  );
}
