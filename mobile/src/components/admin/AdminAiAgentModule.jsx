import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import Svg, { Circle, Line, Polygon, Polyline, Text as SvgText } from "react-native-svg";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  RefreshCw,
  Send,
  Sparkles,
  TrendingUp,
  Truck,
  XCircle,
} from "lucide-react-native";
import { api } from "../../utils/api";

const SUB_TABS = [
  { key: "insights", label: "Suggestions" },
  { key: "charts", label: "Forecast & Slots" },
  { key: "fleet", label: "Fleet & Routes" },
  { key: "chat", label: "Ask AI" },
];

const STARTER_QUESTIONS = [
  "Where should we deploy additional delivery agents?",
  "What are the best delivery time slots?",
  "Which agents are overloaded or underutilized?",
  "Forecast 7-day zone demand.",
];

const PRIORITY_COLORS = {
  HIGH: { bg: "rgba(239, 68, 68, 0.14)", text: "#dc2626" },
  MEDIUM: { bg: "rgba(245, 158, 11, 0.14)", text: "#d97706" },
  LOW: { bg: "rgba(16, 185, 129, 0.14)", text: "#059669" },
};

function MobileForecastChart({ forecast, theme }) {
  const days = forecast?.next7Days || [];
  if (days.length === 0) {
    return (
      <Text style={{ fontSize: 12, color: theme.textMuted, textAlign: "center", padding: 16 }}>
        Not enough historical orders to plot forecast.
      </Text>
    );
  }

  const width = 320;
  const height = 165;
  const pad = { top: 18, right: 14, bottom: 28, left: 28 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const maxVal = Math.max(4, ...days.map((d) => Math.max(d.upperBound || 0, d.predictedOrders || 0)));

  const xAt = (i) =>
    days.length === 1 ? pad.left + innerW / 2 : pad.left + (i / (days.length - 1)) * innerW;
  const yAt = (val) => pad.top + innerH - (Math.max(0, val) / maxVal) * innerH;

  const linePoints = days.map((d, i) => `${xAt(i)},${yAt(d.predictedOrders)}`).join(" ");
  const bandPoints = [
    ...days.map((d, i) => `${xAt(i)},${yAt(d.upperBound)}`),
    ...[...days].reverse().map((d, i) => `${xAt(days.length - 1 - i)},${yAt(d.lowerBound)}`),
  ].join(" ");

  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
      {[0, 0.5, 1].map((t) => {
        const y = pad.top + innerH * (1 - t);
        return (
          <React.Fragment key={t}>
            <Line
              x1={pad.left}
              y1={y}
              x2={width - pad.right}
              y2={y}
              stroke={theme.border}
              strokeDasharray="3,3"
            />
            <SvgText x={pad.left - 5} y={y + 3} fontSize="9" fill={theme.textMuted} textAnchor="end">
              {Math.round(maxVal * t)}
            </SvgText>
          </React.Fragment>
        );
      })}
      <Polygon points={bandPoints} fill="rgba(37, 99, 235, 0.16)" />
      <Polyline fill="none" stroke="#2563eb" strokeWidth="2.4" points={linePoints} />
      {days.map((d, i) => {
        const x = xAt(i);
        const y = yAt(d.predictedOrders);
        return (
          <React.Fragment key={d.date}>
            <Circle cx={x} cy={y} r="4" fill="#2563eb" />
            <SvgText x={x} y={y - 7} fontSize="9" fontWeight="bold" fill={theme.textPrimary} textAnchor="middle">
              {d.predictedOrders}
            </SvgText>
            <SvgText x={x} y={height - 8} fontSize="9" fill={theme.textMuted} textAnchor="middle">
              {d.dayLabel.split(",")[0]}
            </SvgText>
          </React.Fragment>
        );
      })}
    </Svg>
  );
}

export default function AdminAiAgentModule({ theme }) {
  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [subTab, setSubTab] = useState("insights");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [decidingKey, setDecidingKey] = useState("");

  const [chatHistory, setChatHistory] = useState([
    {
      role: "assistant",
      content:
        "Hello Admin. Ask me about agent deployment zones, best delivery time slots, workload balance, delays, or 7-day demand forecasts.",
      citedMetrics: [],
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
      setError(err.message || "Failed to save decision.");
    } finally {
      setDecidingKey("");
    }
  };

  const handleAsk = async (preset = null) => {
    const q = String(preset ?? questionDraft).trim();
    if (!q || asking) return;
    if (!preset) setQuestionDraft("");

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
          },
        ]);
      }
    } catch (err) {
      setChatHistory((prev) => [
        ...prev,
        { role: "assistant", content: err.message || "Unable to respond right now.", citedMetrics: [] },
      ]);
    } finally {
      setAsking(false);
    }
  };

  const filteredRecs = useMemo(() => {
    const list = insights?.recommendations || [];
    if (statusFilter === "ALL") return list;
    return list.filter((r) => r.status === statusFilter);
  }, [insights, statusFilter]);

  if (loading && !insights) {
    return (
      <View style={{ padding: 36, alignItems: "center", gap: 10 }}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text style={{ fontSize: 13, fontWeight: "700", color: theme.textMuted }}>
          Running SQL Analytics & Forecast Models...
        </Text>
      </View>
    );
  }

  const summary = insights?.summary || {};
  const demandForecast = insights?.demandForecast || {};
  const timeSlots = insights?.timeSlotAnalysis?.slots || [];
  const agents = insights?.agentAnalytics?.agents || [];
  const delayZones = insights?.zoneAnalytics?.delayProneZones || [];
  const routes = insights?.zoneAnalytics?.inefficientRoutes || [];

  return (
    <View style={{ gap: 14 }}>
      {/* Executive Header */}
      <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
        <View style={styles.headerRow}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
            <View style={[styles.iconBox, { backgroundColor: theme.primary }]}>
              <Bot size={18} color={theme.textActiveItem} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: "900", color: theme.textPrimary }}>
                AI Logistics Agent
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
                <Sparkles size={11} color="#059669" />
                <Text style={{ fontSize: 10, fontWeight: "700", color: "#059669" }}>
                  {insights?.llmPowered ? "SQL + ML + Gemini Grounded" : "SQL + ML Statistical Mode"}
                </Text>
              </View>
            </View>
          </View>

          <TouchableOpacity
            disabled={refreshing}
            onPress={() => loadInsights(true)}
            style={[styles.refreshBtn, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
          >
            <RefreshCw size={13} color={theme.primary} />
            <Text style={{ fontSize: 11, fontWeight: "700", color: theme.primary }}>
              {refreshing ? "..." : "Refresh"}
            </Text>
          </TouchableOpacity>
        </View>

        {!!error && (
          <Text style={{ fontSize: 12, color: "#dc2626", fontWeight: "600" }}>{error}</Text>
        )}

        <View style={[styles.briefBox, { backgroundColor: theme.bgApp, borderColor: theme.border }]}>
          <Text style={{ fontSize: 12, color: theme.textPrimary, lineHeight: 18 }}>
            <Text style={{ fontWeight: "800", color: theme.primary }}>Executive Briefing: </Text>
            {insights?.executiveBriefing}
          </Text>
        </View>

        {/* Compact KPI Row */}
        <View style={styles.kpiGrid}>
          <View style={[styles.kpiTile, { backgroundColor: theme.bgApp, borderColor: theme.border }]}>
            <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>SHIPMENTS</Text>
            <Text style={[styles.kpiValue, { color: theme.textPrimary }]}>{summary.totalOrders ?? 0}</Text>
            <Text style={{ fontSize: 10, color: theme.textMuted }}>{summary.completionRate ?? 100}% done</Text>
          </View>
          <View style={[styles.kpiTile, { backgroundColor: theme.bgApp, borderColor: theme.border }]}>
            <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>ONLINE FLEET</Text>
            <Text style={[styles.kpiValue, { color: theme.textPrimary }]}>
              {summary.onlineAgents ?? 0}/{summary.fleetCount ?? 0}
            </Text>
            <Text style={{ fontSize: 10, color: theme.textMuted }}>
              {summary.overloadedAgentsCount ?? 0} overloaded
            </Text>
          </View>
          <View style={[styles.kpiTile, { backgroundColor: theme.bgApp, borderColor: theme.border }]}>
            <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>7D FORECAST</Text>
            <Text style={[styles.kpiValue, { color: theme.textPrimary }]}>
              {demandForecast.totalPredictedNext7Days ?? 0}
            </Text>
            <Text style={{ fontSize: 10, color: theme.textMuted }}>
              {demandForecast.confidence ?? 0}% conf.
            </Text>
          </View>
        </View>
      </View>

      {/* Sub-navigation Tabs */}
      <View style={styles.subTabRow}>
        {SUB_TABS.map((t) => {
          const active = subTab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              onPress={() => setSubTab(t.key)}
              style={[
                styles.subTabBtn,
                {
                  backgroundColor: active ? theme.primary : theme.bgCard,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: active ? "800" : "600",
                  color: active ? theme.textActiveItem : theme.textMuted,
                }}
              >
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* TAB 1: SUGGESTIONS (ACCEPT / REJECT) */}
      {subTab === "insights" && (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {["ALL", "PENDING", "ACCEPTED", "REJECTED"].map((st) => (
              <TouchableOpacity
                key={st}
                onPress={() => setStatusFilter(st)}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: statusFilter === st ? theme.primary : theme.bgCard,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 10,
                    fontWeight: "800",
                    color: statusFilter === st ? theme.textActiveItem : theme.textMuted,
                  }}
                >
                  {st}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {filteredRecs.map((rec) => {
            const pCol = PRIORITY_COLORS[rec.priority] || PRIORITY_COLORS.MEDIUM;
            const busy = decidingKey === rec.key;
            return (
              <View
                key={rec.key}
                style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
              >
                <View style={{ flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                  <View style={[styles.badge, { backgroundColor: pCol.bg }]}>
                    <Text style={{ fontSize: 10, fontWeight: "800", color: pCol.text }}>
                      {rec.priority} PRIORITY
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <View style={[styles.badge, { backgroundColor: theme.bgApp }]}>
                      <Text style={{ fontSize: 10, fontWeight: "700", color: theme.textPrimary }}>
                        {rec.confidence}% Conf.
                      </Text>
                    </View>
                    {rec.status !== "PENDING" && (
                      <View
                        style={[
                          styles.badge,
                          {
                            backgroundColor:
                              rec.status === "ACCEPTED"
                                ? "rgba(16,185,129,0.14)"
                                : "rgba(239,68,68,0.14)",
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: "800",
                            color: rec.status === "ACCEPTED" ? "#059669" : "#dc2626",
                          }}
                        >
                          {rec.status}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>

                <Text style={{ fontSize: 14, fontWeight: "800", color: theme.textPrimary }}>
                  {rec.title}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 18 }}>
                  {rec.llmExplanation || rec.summary}
                </Text>
                <Text style={{ fontSize: 11, fontWeight: "700", color: theme.primary }}>
                  Action: {rec.actionText}
                </Text>

                {rec.supportingMetrics?.length > 0 && (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {rec.supportingMetrics.map((m) => (
                      <View
                        key={m.label}
                        style={[styles.metricChip, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
                      >
                        <Text style={{ fontSize: 10, color: theme.textMuted }}>
                          {m.label}: <Text style={{ fontWeight: "800", color: theme.textPrimary }}>{m.value}</Text>
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                <View style={styles.actionRow}>
                  <TouchableOpacity
                    disabled={busy || rec.status === "ACCEPTED"}
                    onPress={() => handleDecision(rec.key, "ACCEPTED")}
                    style={[
                      styles.actionBtn,
                      { backgroundColor: theme.primary, opacity: rec.status === "ACCEPTED" ? 0.55 : 1 },
                    ]}
                  >
                    <CheckCircle2 size={14} color={theme.textActiveItem} />
                    <Text style={{ fontSize: 12, fontWeight: "800", color: theme.textActiveItem }}>
                      {rec.status === "ACCEPTED" ? "Accepted" : "Accept"}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={busy || rec.status === "REJECTED"}
                    onPress={() => handleDecision(rec.key, "REJECTED")}
                    style={[
                      styles.actionBtn,
                      {
                        backgroundColor: theme.bgApp,
                        borderColor: theme.border,
                        borderWidth: 1,
                        opacity: rec.status === "REJECTED" ? 0.55 : 1,
                      },
                    ]}
                  >
                    <XCircle size={14} color={theme.textSecondary} />
                    <Text style={{ fontSize: 12, fontWeight: "800", color: theme.textSecondary }}>
                      {rec.status === "REJECTED" ? "Rejected" : "Reject"}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* TAB 2: FORECAST & TIME SLOTS */}
      {subTab === "charts" && (
        <View style={{ gap: 12 }}>
          <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <TrendingUp size={16} color={theme.primary} />
              <Text style={{ fontSize: 13, fontWeight: "800", color: theme.textPrimary }}>
                7-Day Shipment Demand Forecast (R² {demandForecast.rSquared})
              </Text>
            </View>
            <MobileForecastChart forecast={demandForecast} theme={theme} />
            <View style={{ gap: 6 }}>
              {(demandForecast.zoneForecastSummary || []).slice(0, 4).map((z) => (
                <View
                  key={z.zone}
                  style={[styles.rowBox, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
                >
                  <Text style={{ fontSize: 12, fontWeight: "700", color: theme.textPrimary, flex: 1 }}>
                    {z.label}
                  </Text>
                  <Text style={{ fontSize: 11, fontWeight: "800", color: theme.primary }}>
                    ~{z.predictedNext7Days} orders ({Math.round(z.share * 100)}%)
                  </Text>
                </View>
              ))}
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Clock size={16} color={theme.primary} />
              <Text style={{ fontSize: 13, fontWeight: "800", color: theme.textPrimary }}>
                Delivery Time-Slot Delay Risk
              </Text>
            </View>
            {timeSlots.map((slot) => {
              const barColor =
                slot.recommendationTag === "OPTIMAL"
                  ? "#10b981"
                  : slot.recommendationTag === "AVOID_PEAK"
                    ? "#ef4444"
                    : "#f59e0b";
              return (
                <View key={slot.key} style={{ gap: 4 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Text style={{ fontSize: 11, fontWeight: "700", color: theme.textPrimary }}>
                      {slot.label}
                    </Text>
                    <Text style={{ fontSize: 11, fontWeight: "800", color: barColor }}>
                      {slot.totalOrders} orders • Risk {slot.delayRiskIndex}/100
                    </Text>
                  </View>
                  <View style={[styles.barTrack, { backgroundColor: theme.bgApp, borderColor: theme.border }]}>
                    <View
                      style={{
                        width: `${Math.min(100, Math.max(6, slot.delayRiskIndex))}%`,
                        height: "100%",
                        backgroundColor: barColor,
                        borderRadius: 999,
                      }}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {/* TAB 3: FLEET & DELAY ROUTES */}
      {subTab === "fleet" && (
        <View style={{ gap: 12 }}>
          <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Truck size={16} color={theme.primary} />
              <Text style={{ fontSize: 13, fontWeight: "800", color: theme.textPrimary }}>
                Agent Utilization & Performance
              </Text>
            </View>
            {agents.map((a) => (
              <View
                key={a.agentId}
                style={[styles.rowBox, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: theme.textPrimary }}>{a.name}</Text>
                  <Text style={{ fontSize: 10, color: theme.textMuted }}>
                    {a.activeJobs} active • {a.completedJobs} delivered • {a.performanceScore}/100
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 3 }}>
                  <Text style={{ fontSize: 10, fontWeight: "800", color: theme.primary }}>
                    {a.utilizationStatus}
                  </Text>
                  {a.isTopPerformer && (
                    <Text style={{ fontSize: 9, fontWeight: "800", color: "#d97706" }}>TOP PERFORMER</Text>
                  )}
                </View>
              </View>
            ))}
          </View>

          <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <AlertTriangle size={16} color="#d97706" />
              <Text style={{ fontSize: 13, fontWeight: "800", color: theme.textPrimary }}>
                Delay-Prone Zones & Routes
              </Text>
            </View>
            {delayZones.slice(0, 4).map((z) => (
              <View
                key={z.zone}
                style={[styles.rowBox, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, fontWeight: "700", color: theme.textPrimary }}>{z.label}</Text>
                  <Text style={{ fontSize: 10, color: theme.textMuted }}>
                    {z.pendingOrders} pending • {z.nearbyOnlineAgents} nearby agents
                  </Text>
                </View>
                <Text style={{ fontSize: 11, fontWeight: "800", color: "#dc2626" }}>
                  {z.delayRate}% delay
                </Text>
              </View>
            ))}
            {routes.slice(0, 3).map((r) => (
              <View
                key={r.corridorKey}
                style={[styles.rowBox, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: theme.textPrimary }}>
                    {r.pickupLabel} → {r.dropLabel}
                  </Text>
                  <Text style={{ fontSize: 10, color: theme.textMuted }}>
                    {r.totalOrders} orders • {r.avgDeliveryHours != null ? `${r.avgDeliveryHours}h avg` : "—"}
                  </Text>
                </View>
                <Text style={{ fontSize: 11, fontWeight: "800", color: "#dc2626" }}>
                  Risk {r.inefficiencyScore}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* TAB 4: CONVERSATIONAL AI ADMIN Q&A */}
      {subTab === "chat" && (
        <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
          <Text style={{ fontSize: 13, fontWeight: "800", color: theme.textPrimary }}>
            Ask AI Logistics Advisor (Admin Only)
          </Text>

          <View style={{ gap: 8 }}>
            {chatHistory.map((m, idx) => {
              const isUser = m.role === "user";
              return (
                <View
                  key={idx}
                  style={[
                    styles.bubble,
                    {
                      alignSelf: isUser ? "flex-end" : "flex-start",
                      backgroundColor: isUser ? theme.primary : theme.bgApp,
                      borderColor: theme.border,
                      borderWidth: isUser ? 0 : 1,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      color: isUser ? theme.textActiveItem : theme.textPrimary,
                      lineHeight: 18,
                    }}
                  >
                    {m.content}
                  </Text>
                  {!isUser && m.citedMetrics?.length > 0 && (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
                      {m.citedMetrics.map((cm) => (
                        <Text
                          key={cm}
                          style={{
                            fontSize: 9,
                            fontWeight: "700",
                            color: theme.textMuted,
                            backgroundColor: theme.bgCard,
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            borderRadius: 999,
                          }}
                        >
                          {cm}
                        </Text>
                      ))}
                    </View>
                  )}
                </View>
              );
            })}
            {asking && (
              <Text style={{ fontSize: 11, color: theme.textMuted }}>Analyzing SQL metrics...</Text>
            )}
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {STARTER_QUESTIONS.map((q) => (
              <TouchableOpacity
                key={q}
                disabled={asking}
                onPress={() => handleAsk(q)}
                style={[styles.filterPill, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
              >
                <Text style={{ fontSize: 10, fontWeight: "600", color: theme.textSecondary }}>{q}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.inputRow}>
            <TextInput
              style={[
                styles.input,
                { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
              ]}
              placeholder="Ask about zones, agents, slots, forecasts..."
              placeholderTextColor={theme.textMuted}
              value={questionDraft}
              onChangeText={setQuestionDraft}
              editable={!asking}
            />
            <TouchableOpacity
              disabled={asking || !questionDraft.trim()}
              onPress={() => handleAsk()}
              style={[
                styles.sendBtn,
                { backgroundColor: theme.primary, opacity: asking || !questionDraft.trim() ? 0.5 : 1 },
              ]}
            >
              <Send size={14} color={theme.textActiveItem} />
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  refreshBtn: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  briefBox: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
  },
  kpiGrid: {
    flexDirection: "row",
    gap: 8,
  },
  kpiTile: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    padding: 9,
  },
  kpiLabel: {
    fontSize: 9,
    fontWeight: "800",
  },
  kpiValue: {
    fontSize: 16,
    fontWeight: "900",
    marginTop: 2,
  },
  subTabRow: {
    flexDirection: "row",
    gap: 6,
  },
  subTabBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 8,
    alignItems: "center",
  },
  filterPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  metricChip: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  actionRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
  },
  actionBtn: {
    flex: 1,
    borderRadius: 8,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  rowBox: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  barTrack: {
    height: 7,
    borderRadius: 999,
    borderWidth: 1,
    overflow: "hidden",
  },
  bubble: {
    maxWidth: "88%",
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  inputRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontSize: 12,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
});
