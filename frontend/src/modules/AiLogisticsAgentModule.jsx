import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  MapPin,
  MessageSquare,
  RefreshCw,
  Route,
  Send,
  Sparkles,
  TrendingUp,
  Truck,
  XCircle,
} from "lucide-react";
import { api } from "../utils/api";

const CATEGORY_LABELS = {
  ALL: "All Insights",
  DEPLOYMENT: "Agent Deployment",
  TIME_SLOT: "Time Slots",
  WORKLOAD_REDISTRIBUTION: "Workload Balance",
  AGENT_PERFORMANCE: "Agent Performance",
  DEMAND_FORECAST: "Demand Forecast",
  DELAY_ROUTE: "Delays & Routes",
};

const PRIORITY_STYLES = {
  HIGH: { bg: "rgba(239, 68, 68, 0.14)", color: "#dc2626", border: "rgba(239, 68, 68, 0.3)" },
  MEDIUM: { bg: "rgba(245, 158, 11, 0.14)", color: "#d97706", border: "rgba(245, 158, 11, 0.3)" },
  LOW: { bg: "rgba(16, 185, 129, 0.14)", color: "#059669", border: "rgba(16, 185, 129, 0.3)" },
};

const UTILIZATION_STYLES = {
  OVERLOADED: { bg: "rgba(239, 68, 68, 0.14)", color: "#dc2626" },
  UNDERUTILIZED: { bg: "rgba(37, 99, 235, 0.14)", color: "#2563eb" },
  BALANCED: { bg: "rgba(16, 185, 129, 0.14)", color: "#059669" },
};

const STARTER_QUESTIONS = [
  "Where should we deploy additional delivery agents?",
  "What are the best delivery time slots to avoid delays?",
  "Which agents are overloaded, underutilized, or top performers?",
  "Forecast zone-wise shipment demand for the next 7 days.",
  "Which routes and zones are most delay-prone?",
];

function DemandForecastSvgChart({ forecast }) {
  const days = forecast?.next7Days || [];
  if (days.length === 0) {
    return (
      <div style={{ padding: "28px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.8rem" }}>
        Not enough historical orders to plot forecast yet.
      </div>
    );
  }

  const width = 540;
  const height = 210;
  const pad = { top: 20, right: 18, bottom: 38, left: 36 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const maxVal = Math.max(
    4,
    ...days.map((d) => Math.max(d.upperBound || 0, d.predictedOrders || 0))
  );

  const xAt = (i) =>
    days.length === 1 ? pad.left + innerW / 2 : pad.left + (i / (days.length - 1)) * innerW;
  const yAt = (val) => pad.top + innerH - (Math.max(0, val) / maxVal) * innerH;

  const linePoints = days.map((d, i) => `${xAt(i)},${yAt(d.predictedOrders)}`).join(" ");
  const bandPoints = [
    ...days.map((d, i) => `${xAt(i)},${yAt(d.upperBound)}`),
    ...[...days].reverse().map((d, i) => `${xAt(days.length - 1 - i)},${yAt(d.lowerBound)}`),
  ].join(" ");

  return (
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", height: "auto", display: "block" }}>
      {[0, 0.25, 0.5, 0.75, 1].map((t) => {
        const y = pad.top + innerH * (1 - t);
        const tick = Math.round(maxVal * t);
        return (
          <g key={t}>
            <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke="var(--border)" strokeDasharray="3 3" />
            <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize="10" fill="var(--text-muted)">
              {tick}
            </text>
          </g>
        );
      })}

      <polygon points={bandPoints} fill="rgba(37, 99, 235, 0.14)" />
      <polyline fill="none" stroke="#2563eb" strokeWidth="2.8" points={linePoints} />

      {days.map((d, i) => {
        const x = xAt(i);
        const y = yAt(d.predictedOrders);
        return (
          <g key={d.date}>
            <circle cx={x} cy={y} r="4.5" fill="#2563eb" stroke="var(--bg-card)" strokeWidth="2" />
            <text x={x} y={y - 9} textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--text-primary)">
              {d.predictedOrders}
            </text>
            <text x={x} y={height - 12} textAnchor="middle" fontSize="10" fill="var(--text-muted)">
              {d.dayLabel.split(",")[0]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function TimeSlotRiskChart({ slots = [] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      {slots.map((slot) => {
        const risk = slot.delayRiskIndex || 0;
        const barColor =
          slot.recommendationTag === "OPTIMAL"
            ? "#10b981"
            : slot.recommendationTag === "AVOID_PEAK"
              ? "#ef4444"
              : "#f59e0b";
        return (
          <div key={slot.key} style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.75rem" }}>
              <span style={{ fontWeight: "700", color: "var(--text-primary)" }}>{slot.label}</span>
              <span style={{ color: "var(--text-muted)", fontSize: "0.7rem" }}>
                {slot.totalOrders} orders
                {slot.avgDeliveryHours != null ? ` • ${slot.avgDeliveryHours}h avg` : ""} • Risk{" "}
                <strong style={{ color: barColor }}>{risk}/100</strong>
              </span>
            </div>
            <div
              style={{
                height: "8px",
                borderRadius: "999px",
                backgroundColor: "var(--bg-app)",
                border: "1px solid var(--border)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${Math.min(100, Math.max(6, risk))}%`,
                  height: "100%",
                  backgroundColor: barColor,
                  borderRadius: "999px",
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function AiLogisticsAgentModule() {
  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [decidingKey, setDecidingKey] = useState("");

  // Conversational Q&A state
  const [chatHistory, setChatHistory] = useState([
    {
      role: "assistant",
      content:
        "Hello Admin. I continuously analyze your SQL shipment records, agent workloads, routes, and time-slot delays. Ask any operational question below.",
      citedMetrics: [],
      suggestedFollowUps: STARTER_QUESTIONS.slice(0, 3),
    },
  ]);
  const [questionDraft, setQuestionDraft] = useState("");
  const [asking, setAsking] = useState(false);

  const loadInsights = useCallback(async (forceRefresh = false) => {
    try {
      setError("");
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      const res = await api.getLogisticsInsights(forceRefresh);
      if (res?.success && res.data) {
        setInsights(res.data);
      }
    } catch (err) {
      setError(err.message || "Failed to load AI logistics insights.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadInsights(false);
  }, [loadInsights]);

  const handleDecision = async (recKey, nextStatus) => {
    try {
      setDecidingKey(recKey);
      const res = await api.decideLogisticsRecommendation(recKey, { status: nextStatus });
      if (res?.success) {
        setInsights((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            recommendations: prev.recommendations.map((r) =>
              r.key === recKey
                ? { ...r, status: res.data?.status || nextStatus, decidedAt: new Date().toISOString() }
                : r
            ),
          };
        });
      }
    } catch (err) {
      setError(err.message || "Could not update recommendation status.");
    } finally {
      setDecidingKey("");
    }
  };

  const handleAskQuestion = async (textOverride = null) => {
    const q = String(textOverride ?? questionDraft).trim();
    if (!q || asking) return;
    if (!textOverride) setQuestionDraft("");

    const nextHistory = [...chatHistory, { role: "user", content: q }];
    setChatHistory(nextHistory);
    setAsking(true);

    try {
      const res = await api.askLogisticsAgent({
        question: q,
        history: nextHistory.map((m) => ({ role: m.role, content: m.content })),
      });
      if (res?.success && res.data) {
        setChatHistory((prev) => [
          ...prev,
          {
            role: "assistant",
            content: res.data.answer,
            citedMetrics: res.data.citedMetrics || [],
            suggestedFollowUps: res.data.suggestedFollowUps || [],
            usedLlm: Boolean(res.data.usedLlm),
          },
        ]);
      }
    } catch (err) {
      setChatHistory((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `Unable to analyze right now: ${err.message || "Request failed."}`,
          citedMetrics: [],
        },
      ]);
    } finally {
      setAsking(false);
    }
  };

  const filteredRecommendations = useMemo(() => {
    const list = insights?.recommendations || [];
    return list.filter((r) => {
      if (categoryFilter !== "ALL" && r.category !== categoryFilter) return false;
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      return true;
    });
  }, [insights, categoryFilter, statusFilter]);

  if (loading && !insights) {
    return (
      <div style={{ padding: "48px", textAlign: "center", color: "var(--text-muted)" }}>
        <Bot size={28} style={{ marginBottom: "10px", opacity: 0.7 }} />
        <div style={{ fontWeight: "700", fontSize: "0.95rem" }}>
          Running SQL Analytics & Statistical Demand Models...
        </div>
      </div>
    );
  }

  const summary = insights?.summary || {};
  const demandForecast = insights?.demandForecast || {};
  const agentAnalytics = insights?.agentAnalytics || {};
  const zoneAnalytics = insights?.zoneAnalytics || {};
  const timeSlotAnalysis = insights?.timeSlotAnalysis || {};

  return (
    <div className="fade-in" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      {/* Header Banner */}
      <div
        className="table-card"
        style={{
          padding: "20px",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius-md)",
          backgroundColor: "var(--bg-card)",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                width: "42px",
                height: "42px",
                borderRadius: "12px",
                backgroundColor: "var(--primary)",
                color: "var(--text-active-item)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Bot size={22} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: "900", color: "var(--text-primary)" }}>
                  AI Logistics Recommendation Agent
                </h2>
                <span
                  style={{
                    fontSize: "0.68rem",
                    fontWeight: "800",
                    padding: "3px 9px",
                    borderRadius: "999px",
                    backgroundColor: insights?.llmPowered ? "rgba(16, 185, 129, 0.14)" : "rgba(37, 99, 235, 0.14)",
                    color: insights?.llmPowered ? "#059669" : "#2563eb",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                  }}
                >
                  <Sparkles size={11} />
                  {insights?.llmPowered ? "SQL + ML + Gemini Grounded" : "SQL + ML Statistical Mode"}
                </span>
              </div>
              <div style={{ fontSize: "0.76rem", color: "var(--text-muted)", marginTop: "3px" }}>
                Admin-only operational intelligence from live shipment records, agent telemetry, routes, and hourly traffic windows.
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            disabled={refreshing}
            onClick={() => loadInsights(true)}
            style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.78rem" }}
          >
            <RefreshCw size={14} /> {refreshing ? "Analyzing..." : "Refresh Analysis"}
          </button>
        </div>

        {error && (
          <div className="auth-error" style={{ fontSize: "0.78rem" }}>
            {error}
          </div>
        )}

        <div
          style={{
            padding: "12px 14px",
            borderRadius: "var(--radius-sm)",
            backgroundColor: "var(--bg-app)",
            border: "1px solid var(--border)",
            fontSize: "0.82rem",
            color: "var(--text-primary)",
            lineHeight: 1.55,
          }}
        >
          <strong style={{ color: "var(--primary)" }}>Executive Briefing: </strong>
          {insights?.executiveBriefing}
        </div>
      </div>

      {/* KPI Strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: "14px" }}>
        {[
          {
            label: "Shipments Analyzed",
            value: summary.totalOrders ?? 0,
            sub: `${summary.completionRate ?? 100}% completion rate`,
          },
          {
            label: "Pending / Active Backlog",
            value: `${summary.pendingOrders ?? 0} / ${summary.activeOrders ?? 0}`,
            sub: `${summary.failedOrders ?? 0} failed total`,
          },
          {
            label: "Fleet Utilization",
            value: `${summary.onlineAgents ?? 0}/${summary.fleetCount ?? 0} Online`,
            sub: `${summary.overloadedAgentsCount ?? 0} overloaded • ${summary.underutilizedAgentsCount ?? 0} idle`,
          },
          {
            label: "Avg Fulfillment Speed",
            value: summary.avgDeliveryHours != null ? `${summary.avgDeliveryHours}h` : "N/A",
            sub: summary.medianDeliveryHours != null ? `Median ${summary.medianDeliveryHours}h` : "Awaiting deliveries",
          },
          {
            label: "7-Day Demand Forecast",
            value: `${demandForecast.totalPredictedNext7Days ?? 0} orders`,
            sub: `${demandForecast.confidence ?? 0}% confidence (R² ${demandForecast.rSquared ?? 0})`,
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="table-card"
            style={{
              padding: "14px 16px",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius-md)",
              backgroundColor: "var(--bg-card)",
            }}
          >
            <div style={{ fontSize: "0.7rem", fontWeight: "700", color: "var(--text-muted)", textTransform: "uppercase" }}>
              {kpi.label}
            </div>
            <div style={{ fontSize: "1.25rem", fontWeight: "900", color: "var(--text-primary)", marginTop: "4px" }}>
              {kpi.value}
            </div>
            <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: "3px" }}>{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Charts Row: 7-Day Forecast & Time Slot Risk */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: "18px" }}>
        <div
          className="table-card"
          style={{
            padding: "18px",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--bg-card)",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "7px" }}>
              <TrendingUp size={17} className="text-primary" />
              <span style={{ fontSize: "0.86rem", fontWeight: "800" }}>7-Day Zone Demand Forecast</span>
            </div>
            <span style={{ fontSize: "0.68rem", color: "var(--text-muted)", fontWeight: "700" }}>
              {demandForecast.slopePerDay >= 0 ? "+" : ""}
              {demandForecast.slopePerDay}/day • R² {demandForecast.rSquared}
            </span>
          </div>

          <DemandForecastSvgChart forecast={demandForecast} />

          {/* Zone Forecast Pills */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "8px" }}>
            {(demandForecast.zoneForecastSummary || []).slice(0, 4).map((z) => (
              <div
                key={z.zone}
                style={{
                  padding: "8px 10px",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--bg-app)",
                  border: "1px solid var(--border)",
                  fontSize: "0.72rem",
                }}
              >
                <div style={{ fontWeight: "800", color: "var(--text-primary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {z.label}
                </div>
                <div style={{ color: "var(--text-muted)", marginTop: "2px" }}>
                  ~<strong>{z.predictedNext7Days}</strong> orders ({Math.round(z.share * 100)}%)
                </div>
              </div>
            ))}
          </div>
        </div>

        <div
          className="table-card"
          style={{
            padding: "18px",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--bg-card)",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "7px" }}>
              <Clock size={17} className="text-primary" />
              <span style={{ fontSize: "0.86rem", fontWeight: "800" }}>Best Delivery Slots & Traffic Risk</span>
            </div>
            <span style={{ fontSize: "0.68rem", color: "#059669", fontWeight: "800" }}>
              Best: {timeSlotAnalysis.bestSlots?.[0]?.label || "N/A"}
            </span>
          </div>

          <TimeSlotRiskChart slots={timeSlotAnalysis.slots} />
        </div>
      </div>

      {/* Recommendations + Conversational Agent Split */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))", gap: "18px", alignItems: "start" }}>
        {/* Actionable Recommendations List */}
        <div
          className="table-card"
          style={{
            padding: "18px",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--bg-card)",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
            <h3 style={{ margin: 0, fontSize: "0.92rem", fontWeight: "800" }}>
              Actionable AI Recommendations ({filteredRecommendations.length})
            </h3>

            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              {["ALL", "PENDING", "ACCEPTED", "REJECTED"].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={statusFilter === st ? "btn btn-primary" : "btn btn-secondary"}
                  style={{ padding: "4px 9px", fontSize: "0.68rem", borderRadius: "999px" }}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Category filter row */}
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
            {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCategoryFilter(key)}
                style={{
                  padding: "4px 10px",
                  fontSize: "0.68rem",
                  fontWeight: categoryFilter === key ? "800" : "600",
                  borderRadius: "999px",
                  border: "1px solid var(--border)",
                  backgroundColor: categoryFilter === key ? "var(--primary-light)" : "var(--bg-app)",
                  color: categoryFilter === key ? "var(--primary)" : "var(--text-muted)",
                  cursor: "pointer",
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {filteredRecommendations.length === 0 ? (
            <div style={{ padding: "24px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.8rem" }}>
              No recommendations matching current filters.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {filteredRecommendations.map((rec) => {
                const pStyle = PRIORITY_STYLES[rec.priority] || PRIORITY_STYLES.MEDIUM;
                const isBusy = decidingKey === rec.key;
                return (
                  <div
                    key={rec.key}
                    style={{
                      padding: "14px",
                      borderRadius: "var(--radius-sm)",
                      backgroundColor: "var(--bg-app)",
                      border: "1px solid var(--border)",
                      display: "flex",
                      flexDirection: "column",
                      gap: "9px",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", flexWrap: "wrap" }}>
                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                        <span
                          style={{
                            fontSize: "0.64rem",
                            fontWeight: "800",
                            padding: "2px 8px",
                            borderRadius: "999px",
                            backgroundColor: pStyle.bg,
                            color: pStyle.color,
                            border: `1px solid ${pStyle.border}`,
                          }}
                        >
                          {rec.priority} PRIORITY
                        </span>
                        <span style={{ fontSize: "0.66rem", fontWeight: "700", color: "var(--text-muted)" }}>
                          {CATEGORY_LABELS[rec.category] || rec.category}
                        </span>
                        <span
                          style={{
                            fontSize: "0.65rem",
                            fontWeight: "800",
                            padding: "2px 8px",
                            borderRadius: "999px",
                            backgroundColor: "var(--bg-card)",
                            border: "1px solid var(--border)",
                            color: "var(--text-primary)",
                          }}
                        >
                          {rec.confidence}% Confidence
                        </span>
                      </div>

                      {rec.status !== "PENDING" && (
                        <span
                          style={{
                            fontSize: "0.65rem",
                            fontWeight: "800",
                            padding: "2px 8px",
                            borderRadius: "999px",
                            backgroundColor:
                              rec.status === "ACCEPTED"
                                ? "rgba(16, 185, 129, 0.14)"
                                : "rgba(239, 68, 68, 0.14)",
                            color: rec.status === "ACCEPTED" ? "#059669" : "#dc2626",
                          }}
                        >
                          {rec.status}
                        </span>
                      )}
                    </div>

                    <div style={{ fontSize: "0.88rem", fontWeight: "800", color: "var(--text-primary)" }}>
                      {rec.title}
                    </div>

                    <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
                      {rec.llmExplanation || rec.summary}
                    </div>

                    <div style={{ fontSize: "0.74rem", color: "var(--primary)", fontWeight: "600" }}>
                      Action: {rec.actionText}
                    </div>

                    {rec.supportingMetrics?.length > 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                        {rec.supportingMetrics.map((m) => (
                          <span
                            key={m.label}
                            style={{
                              fontSize: "0.68rem",
                              padding: "3px 8px",
                              borderRadius: "6px",
                              backgroundColor: "var(--bg-card)",
                              border: "1px solid var(--border)",
                              color: "var(--text-muted)",
                            }}
                          >
                            {m.label}: <strong style={{ color: "var(--text-primary)" }}>{m.value}</strong>
                          </span>
                        ))}
                      </div>
                    )}

                    <div style={{ display: "flex", gap: "8px", paddingTop: "4px", borderTop: "1px solid var(--border)" }}>
                      <button
                        type="button"
                        disabled={isBusy || rec.status === "ACCEPTED"}
                        onClick={() => handleDecision(rec.key, "ACCEPTED")}
                        className="btn btn-primary"
                        style={{
                          flex: 1,
                          padding: "6px 10px",
                          fontSize: "0.74rem",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "5px",
                          opacity: rec.status === "ACCEPTED" ? 0.6 : 1,
                        }}
                      >
                        <CheckCircle2 size={14} /> {rec.status === "ACCEPTED" ? "Accepted" : "Accept"}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || rec.status === "REJECTED"}
                        onClick={() => handleDecision(rec.key, "REJECTED")}
                        className="btn btn-secondary"
                        style={{
                          flex: 1,
                          padding: "6px 10px",
                          fontSize: "0.74rem",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "5px",
                          opacity: rec.status === "REJECTED" ? 0.6 : 1,
                        }}
                      >
                        <XCircle size={14} /> {rec.status === "REJECTED" ? "Rejected" : "Reject"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Conversational Admin Logistics Assistant */}
        <div
          className="table-card"
          style={{
            padding: "18px",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--bg-card)",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <MessageSquare size={17} className="text-primary" />
              <span style={{ fontSize: "0.9rem", fontWeight: "800" }}>Ask AI Logistics Advisor</span>
            </div>
            <span style={{ fontSize: "0.68rem", color: "var(--text-muted)", fontWeight: "700" }}>
              Live DB Grounded
            </span>
          </div>

          <div
            style={{
              height: "330px",
              overflowY: "auto",
              padding: "12px",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "var(--bg-app)",
              border: "1px solid var(--border)",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            {chatHistory.map((msg, idx) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={idx}
                  style={{
                    alignSelf: isUser ? "flex-end" : "flex-start",
                    maxWidth: "88%",
                    padding: "9px 12px",
                    borderRadius: isUser ? "14px 14px 4px 14px" : "14px 14px 14px 4px",
                    backgroundColor: isUser ? "var(--primary)" : "var(--bg-card)",
                    color: isUser ? "var(--text-active-item)" : "var(--text-primary)",
                    border: isUser ? "none" : "1px solid var(--border)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                    fontSize: "0.8rem",
                    lineHeight: 1.45,
                  }}
                >
                  <div>{msg.content}</div>
                  {!isUser && msg.citedMetrics?.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "5px" }}>
                      {msg.citedMetrics.map((cm) => (
                        <span
                          key={cm}
                          style={{
                            fontSize: "0.65rem",
                            fontWeight: "700",
                            padding: "2px 7px",
                            borderRadius: "999px",
                            backgroundColor: "var(--bg-app)",
                            border: "1px solid var(--border)",
                            color: "var(--text-muted)",
                          }}
                        >
                          {cm}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {asking && (
              <div style={{ fontSize: "0.74rem", color: "var(--text-muted)", fontStyle: "italic" }}>
                Analyzing SQL metrics...
              </div>
            )}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {STARTER_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={asking}
                onClick={() => handleAskQuestion(q)}
                className="btn btn-secondary"
                style={{ fontSize: "0.68rem", padding: "4px 9px", borderRadius: "999px", textAlign: "left" }}
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAskQuestion();
            }}
            style={{ display: "flex", gap: "8px" }}
          >
            <input
              type="text"
              className="form-input"
              placeholder="Ask about zones, agents, time slots, forecasts, or delays..."
              value={questionDraft}
              onChange={(e) => setQuestionDraft(e.target.value)}
              disabled={asking}
              style={{ flex: 1, fontSize: "0.8rem", borderRadius: "999px", padding: "8px 14px" }}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={asking || !questionDraft.trim()}
              style={{ borderRadius: "999px", padding: "8px 14px", display: "inline-flex", alignItems: "center", gap: "5px" }}
            >
              <Send size={14} /> Ask
            </button>
          </form>
        </div>
      </div>

      {/* Fleet Performance & Zone/Route Diagnostics Tables */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))", gap: "18px" }}>
        {/* Agent Utilization Table */}
        <div
          className="table-card"
          style={{
            padding: "18px",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--bg-card)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
            <Truck size={17} className="text-primary" />
            <h3 style={{ margin: 0, fontSize: "0.88rem", fontWeight: "800" }}>
              Agent Workload & Performance Breakdown
            </h3>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Agent</th>
                  <th>Status</th>
                  <th>Active / Done</th>
                  <th>Score</th>
                  <th>Classification</th>
                </tr>
              </thead>
              <tbody>
                {(agentAnalytics.agents || []).map((a) => {
                  const uStyle = UTILIZATION_STYLES[a.utilizationStatus] || UTILIZATION_STYLES.BALANCED;
                  return (
                    <tr key={a.agentId}>
                      <td>
                        <div style={{ fontWeight: "700", fontSize: "0.78rem" }}>{a.name}</div>
                        <div style={{ fontSize: "0.67rem", color: "var(--text-muted)" }}>
                          {a.vehicleType || "Vehicle"} {a.avgRating != null ? `• ★ ${a.avgRating}` : ""}
                        </div>
                      </td>
                      <td>
                        <span style={{ fontSize: "0.68rem", fontWeight: "700", color: a.availability ? "#059669" : "var(--text-muted)" }}>
                          {a.availability ? "ONLINE" : "OFFLINE"}
                        </span>
                      </td>
                      <td style={{ fontSize: "0.76rem" }}>
                        <strong>{a.activeJobs}</strong> / {a.completedJobs}
                      </td>
                      <td style={{ fontSize: "0.76rem", fontWeight: "800" }}>{a.performanceScore}/100</td>
                      <td>
                        <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                          <span
                            style={{
                              fontSize: "0.64rem",
                              fontWeight: "800",
                              padding: "2px 7px",
                              borderRadius: "999px",
                              backgroundColor: uStyle.bg,
                              color: uStyle.color,
                            }}
                          >
                            {a.utilizationStatus}
                          </span>
                          {a.isTopPerformer && (
                            <span
                              style={{
                                fontSize: "0.64rem",
                                fontWeight: "800",
                                padding: "2px 7px",
                                borderRadius: "999px",
                                backgroundColor: "rgba(245, 158, 11, 0.16)",
                                color: "#d97706",
                              }}
                            >
                              TOP
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Delay-Prone Zones & Inefficient Routes */}
        <div
          className="table-card"
          style={{
            padding: "18px",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--bg-card)",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <AlertTriangle size={17} style={{ color: "#d97706" }} />
            <h3 style={{ margin: 0, fontSize: "0.88rem", fontWeight: "800" }}>
              Delay-Prone Zones & Route Corridors
            </h3>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <div style={{ fontSize: "0.72rem", fontWeight: "800", color: "var(--text-muted)", textTransform: "uppercase", display: "flex", alignItems: "center", gap: "5px" }}>
              <MapPin size={12} /> High-Pressure / Delay-Prone Zones
            </div>
            {(zoneAnalytics.delayProneZones || []).length === 0 ? (
              <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>No delay-prone zones flagged.</div>
            ) : (
              (zoneAnalytics.delayProneZones || []).slice(0, 4).map((z) => (
                <div
                  key={z.zone}
                  style={{
                    padding: "8px 10px",
                    borderRadius: "var(--radius-sm)",
                    backgroundColor: "var(--bg-app)",
                    border: "1px solid var(--border)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "0.74rem",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: "700" }}>{z.label}</div>
                    <div style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>
                      {z.totalOrders} orders • {z.pendingOrders} pending • {z.nearbyOnlineAgents} nearby agents
                    </div>
                  </div>
                  <div style={{ textAlign: "right", fontSize: "0.7rem", fontWeight: "800", color: z.delayRate > 20 ? "#dc2626" : "#d97706" }}>
                    {z.delayRate}% delay
                    <div style={{ fontSize: "0.66rem", color: "var(--text-muted)", fontWeight: "600" }}>
                      {z.avgDeliveryHours != null ? `${z.avgDeliveryHours}h avg` : "—"}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <div style={{ fontSize: "0.72rem", fontWeight: "800", color: "var(--text-muted)", textTransform: "uppercase", display: "flex", alignItems: "center", gap: "5px" }}>
              <Route size={12} /> Inefficient Delivery Corridors
            </div>
            {(zoneAnalytics.inefficientRoutes || []).length === 0 ? (
              <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>No inefficient route corridors detected.</div>
            ) : (
              (zoneAnalytics.inefficientRoutes || []).slice(0, 4).map((r) => (
                <div
                  key={r.corridorKey}
                  style={{
                    padding: "8px 10px",
                    borderRadius: "var(--radius-sm)",
                    backgroundColor: "var(--bg-app)",
                    border: "1px solid var(--border)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "0.74rem",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: "700" }}>
                      {r.pickupLabel} → {r.dropLabel}
                    </div>
                    <div style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>
                      {r.totalOrders} shipments {r.distanceKm != null ? `• ${r.distanceKm} km` : ""} {r.avgDeliveryHours != null ? `• ${r.avgDeliveryHours}h avg` : ""}
                    </div>
                  </div>
                  <span style={{ fontSize: "0.7rem", fontWeight: "800", color: "#dc2626", whiteSpace: "nowrap" }}>
                    Risk {r.inefficiencyScore}/100
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
