import React, { useEffect, useState } from "react";
import { Sparkles, CheckCircle2, AlertTriangle, History, Activity } from "lucide-react";
import { api } from "../utils/api";

const FACTOR_LABELS = [
  { key: "pickupProximity", label: "Pickup Proximity (30%)" },
  { key: "deliverySuccessRate", label: "Success Rate (25%)" },
  { key: "currentWorkload", label: "Workload (20%)" },
  { key: "customerRating", label: "Customer Rating (15%)" },
  { key: "onTimeDeliveryRate", label: "On-Time SLA (10%)" },
];

export default function AssignAgentModal({
  isOpen,
  order,
  onClose,
  onAssigned,
  titlePrefix = "Assign Agent",
}) {
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [data, setData] = useState(null);
  const [selectedAgentId, setSelectedAgentId] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!isOpen || !order?.id) return;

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
        if (!cancelled) setErrorMessage(err.message || "Failed to load recommendations.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, order?.id]);

  if (!isOpen || !order) return null;

  const isDelivered = order.status === "DELIVERED";
  const hasActiveAssignment =
    !isDelivered &&
    Boolean(order.assignedAgentId) &&
    !["PENDING", "FAILED"].includes(order.status);

  const recommendations = data?.recommendations || [];
  const recommended = data?.recommendedAgent || null;
  const selectedEval =
    recommendations.find((r) => String(r.agentId) === String(selectedAgentId)) || recommended;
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

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!selectedAgentId) return;
    submitAssignment(Number(selectedAgentId));
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        onSubmit={handleManualSubmit}
        className="modal-content"
        style={{ maxWidth: "660px" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <span className="modal-title">
            {titlePrefix} — {order.orderNumber}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-icon"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {errorMessage && <div className="auth-error">{errorMessage}</div>}

          {isDelivered && (
            <div className="auth-error">
              Delivered orders cannot be reassigned. To reopen or correct status, use Override Status instead.
            </div>
          )}

          {hasActiveAssignment && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: "var(--radius-sm)",
                backgroundColor: "rgba(245, 158, 11, 0.1)",
                border: "1px solid var(--status-pending)",
                fontSize: "0.75rem",
                display: "flex",
                gap: "8px",
                alignItems: "flex-start",
              }}
            >
              <AlertTriangle size={16} style={{ color: "var(--status-pending)", flexShrink: 0, marginTop: "1px" }} />
              <div>
                <strong>Active Assignment Override:</strong> Currently assigned to{" "}
                <strong>
                  {order.assignedAgent
                    ? `${order.assignedAgent.firstName} ${order.assignedAgent.lastName}`
                    : `Agent #${order.assignedAgentId}`}
                </strong>
                . Duplicate assignment to the same driver is blocked; select a different driver to override.
              </div>
            </div>
          )}

          {loading ? (
            <div style={{ padding: "24px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.8rem" }}>
              <Activity className="animate-spin" size={22} style={{ marginBottom: "6px" }} />
              <div>Evaluating eligible delivery agents...</div>
            </div>
          ) : (
            <>
              {/* Recommended Agent Highlight */}
              {recommended ? (
                <div
                  style={{
                    padding: "14px",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--primary)",
                    backgroundColor: "var(--bg-app)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <Sparkles size={16} className="text-primary" />
                      <span style={{ fontSize: "0.8rem", fontWeight: "800", color: "var(--primary)" }}>
                        Recommended: {recommended.firstName} {recommended.lastName}
                      </span>
                      <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                        ({recommended.vehicleType} • {recommended.vehicleNumber})
                      </span>
                    </div>
                    <span
                      style={{
                        fontSize: "0.75rem",
                        fontWeight: "800",
                        padding: "3px 10px",
                        borderRadius: "12px",
                        backgroundColor: "var(--primary-light)",
                        color: "var(--primary)",
                      }}
                    >
                      Score: {recommended.totalScore} / 100
                    </span>
                  </div>

                  {/* Transparent Selection Reasons */}
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                    {recommended.selectionReasons?.map((reason, idx) => (
                      <span
                        key={idx}
                        style={{
                          fontSize: "0.68rem",
                          padding: "3px 8px",
                          borderRadius: "4px",
                          backgroundColor: "var(--bg-card)",
                          border: "1px solid var(--border)",
                          color: "var(--text-secondary)",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                        }}
                      >
                        <CheckCircle2 size={10} style={{ color: "var(--status-delivered)" }} />
                        {reason}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="auth-error">
                  No eligible online delivery agents are currently available for assignment. Mark one or more agents <strong>Online</strong> in the <strong>Delivery Agents</strong> tab (or in the Agent mobile app) to score and assign them.
                </div>
              )}

              {/* Manual / Ranked Driver Selection */}
              {recommendations.length > 0 && (
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Select Agent (Ranked by Weighted Score)</label>
                  <select
                    className="form-input"
                    value={selectedAgentId}
                    onChange={(e) => setSelectedAgentId(e.target.value)}
                    required
                  >
                    <option value="">-- Choose Eligible Agent --</option>
                    {recommendations.map((agent) => {
                      const isSameActive = hasActiveAssignment && agent.isCurrentlyAssigned;
                      return (
                        <option
                          key={agent.agentId}
                          value={agent.agentId}
                          disabled={isSameActive}
                        >
                          #{agent.rank} {agent.firstName} {agent.lastName} — {agent.totalScore}/100 (
                          {agent.metrics.distanceKm !== null ? `${agent.metrics.distanceKm} km, ` : ""}
                          {agent.metrics.activeOrdersCount} active)
                          {isSameActive ? " [Currently Assigned]" : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              {/* Selected Agent Score Breakdown */}
              {selectedEval?.breakdown && (
                <div
                  style={{
                    padding: "12px",
                    borderRadius: "var(--radius-sm)",
                    border: "1px solid var(--border)",
                    backgroundColor: "var(--bg-card)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", fontWeight: "700" }}>
                    <span>
                      Score Breakdown: {selectedEval.firstName} {selectedEval.lastName}
                    </span>
                    <span className="text-primary">{selectedEval.totalScore} / 100</span>
                  </div>
                  {FACTOR_LABELS.map(({ key, label }) => {
                    const f = selectedEval.breakdown[key];
                    if (!f) return null;
                    return (
                      <div key={key} style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.7rem", color: "var(--text-secondary)" }}>
                          <span>{label}</span>
                          <span>
                            <strong>{f.rawScore}/100</strong> (+{f.weightedPoints} pts)
                          </span>
                        </div>
                        <div style={{ height: "5px", borderRadius: "3px", backgroundColor: "var(--border)", overflow: "hidden" }}>
                          <div
                            style={{
                              height: "100%",
                              width: `${Math.max(2, Math.min(100, f.rawScore))}%`,
                              backgroundColor: "var(--primary)",
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {hasActiveAssignment && (
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Override Reason (Optional)</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g., Driver closer to pickup / workload rebalancing"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                  />
                </div>
              )}

              {ineligibleAgents.length > 0 && (
                <div style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>
                  Unavailable agents ({ineligibleAgents.length}):{" "}
                  {ineligibleAgents.map((a) => `${a.firstName} ${a.lastName} (${a.reason})`).join(", ")}
                </div>
              )}

              {assignmentHistory.length > 0 && (
                <div style={{ borderTop: "1px solid var(--border)", paddingTop: "10px" }}>
                  <div style={{ fontSize: "0.75rem", fontWeight: "800", marginBottom: "6px", display: "flex", alignItems: "center", gap: "6px" }}>
                    <History size={13} className="text-primary" /> Assignment History ({assignmentHistory.length})
                  </div>
                  <div style={{ maxHeight: "110px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "6px" }}>
                    {assignmentHistory.map((h) => (
                      <div
                        key={h.id}
                        style={{
                          fontSize: "0.7rem",
                          padding: "6px 8px",
                          borderRadius: "var(--radius-sm)",
                          backgroundColor: "var(--bg-app)",
                          border: "1px solid var(--border)",
                          display: "flex",
                          justifyContent: "space-between",
                          gap: "8px",
                        }}
                      >
                        <span>
                          <strong>{h.assignmentMode}</strong> → {h.agent?.firstName} {h.agent?.lastName}
                          {h.score != null ? ` (${h.score}/100)` : ""}
                          {h.overrideReason ? ` — "${h.overrideReason}"` : ""}
                        </span>
                        <span style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                          {new Date(h.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-footer" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
          <button
            type="button"
            className="btn"
            style={{ backgroundColor: "var(--primary-light)", color: "var(--primary)", fontWeight: "700" }}
            disabled={isDelivered || loading || submitting || !recommended}
            onClick={() => submitAssignment("auto")}
          >
            <Sparkles size={14} />{" "}
            {submitting ? "Assigning..." : hasActiveAssignment ? "Override with Recommended" : "Auto-Assign Recommended"}
          </button>
          <div style={{ display: "flex", gap: "8px" }}>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isDelivered || loading || submitting || !selectedAgentId}
            >
              {hasActiveAssignment ? "Confirm Override" : "Assign Driver"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
