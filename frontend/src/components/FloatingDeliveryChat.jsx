import React, { useEffect, useMemo, useState } from "react";
import { Bot, MessageSquare, Package, X } from "lucide-react";
import DeliveryChatPanel from "./DeliveryChatPanel";

const ACTIVE_CHAT_STATUSES = ["ASSIGNED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"];

function getOrderPriority(order) {
  if (!order) return 99;
  if (ACTIVE_CHAT_STATUSES.includes(order.status)) return 0;
  if (order.status === "PENDING") return 1;
  return 2;
}

function getUserPartyTag(order, user) {
  if (!order || !user) return "";
  const uid = Number(user.id);
  const email = String(user.email || "").trim().toLowerCase();
  const isSender =
    Number(order.customerId) === uid ||
    (email && String(order.senderEmail || "").trim().toLowerCase() === email);
  const isReceiver =
    Number(order.receiverCustomerId) === uid ||
    (email && String(order.receiverEmail || "").trim().toLowerCase() === email);

  if (isSender && isReceiver) return "Sender & Receiver";
  if (isReceiver) return "Receiver";
  if (isSender) return "Sender";
  return "";
}

function formatAgentName(order) {
  const first = order?.agent?.user?.firstName || "";
  const last = order?.agent?.user?.lastName || "";
  return `${first} ${last}`.trim();
}

export default function FloatingDeliveryChat({
  orders = [],
  selectedOrderId = null,
  viewerRole = "CUSTOMER",
  user = null,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [pickedOrderId, setPickedOrderId] = useState(null);

  const sortedOrders = useMemo(() => {
    return [...(orders || [])].sort((a, b) => {
      const pDiff = getOrderPriority(a) - getOrderPriority(b);
      if (pDiff !== 0) return pDiff;
      return new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0);
    });
  }, [orders]);

  const activeAssignedCount = useMemo(
    () => sortedOrders.filter((o) => ACTIVE_CHAT_STATUSES.includes(o.status)).length,
    [sortedOrders]
  );

  useEffect(() => {
    if (selectedOrderId && sortedOrders.some((o) => Number(o.id) === Number(selectedOrderId))) {
      setPickedOrderId(Number(selectedOrderId));
    }
  }, [selectedOrderId, sortedOrders]);

  const activeOrder = useMemo(() => {
    if (pickedOrderId) {
      const match = sortedOrders.find((o) => Number(o.id) === Number(pickedOrderId));
      if (match) return match;
    }
    if (selectedOrderId) {
      const match = sortedOrders.find((o) => Number(o.id) === Number(selectedOrderId));
      if (match) return match;
    }
    return sortedOrders[0] || null;
  }, [pickedOrderId, selectedOrderId, sortedOrders]);

  const isAgentViewer = String(viewerRole).toUpperCase() === "AGENT";
  const launcherLabel = "Delivery Chat";
  const headerTitle = isAgentViewer ? "Chat with Sender & Receiver" : "Chat with Agent & Receiver";

  const activeAgentName = activeOrder ? formatAgentName(activeOrder) : "";
  const activePartyTag = !isAgentViewer && activeOrder ? getUserPartyTag(activeOrder, user) : "";

  const headerSubtitle = isAgentViewer
    ? activeOrder
      ? `Order #${activeOrder.orderNumber}`
      : "1-on-1 chat with Sender & Receiver"
    : activePartyTag === "Receiver"
      ? activeAgentName
        ? `Order #${activeOrder.orderNumber} • Agent: ${activeAgentName}`
        : `Order #${activeOrder?.orderNumber || ""} • Receiver`
      : activeOrder
        ? `Order #${activeOrder.orderNumber}${activeAgentName ? ` • Agent: ${activeAgentName}` : ""}`
        : "1-on-1 chat with Agent & Receiver";

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label={launcherLabel}
          style={{
            position: "fixed",
            bottom: "22px",
            right: "22px",
            zIndex: 1200,
            display: "flex",
            alignItems: "center",
            gap: "10px",
            padding: "12px 18px",
            borderRadius: "999px",
            border: "1px solid var(--border)",
            backgroundColor: "var(--primary)",
            color: "var(--text-active-item)",
            boxShadow: "0 12px 30px rgba(0, 0, 0, 0.22)",
            cursor: "pointer",
            fontWeight: "800",
            fontSize: "0.84rem",
          }}
        >
          <span
            style={{
              width: "28px",
              height: "28px",
              borderRadius: "999px",
              backgroundColor: "rgba(255, 255, 255, 0.16)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Bot size={16} />
          </span>
          <span>{launcherLabel}</span>
          {activeAssignedCount > 0 && (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "2px 8px",
                borderRadius: "999px",
                backgroundColor: "#10b981",
                color: "#ffffff",
                fontSize: "0.68rem",
                fontWeight: "800",
              }}
            >
              {activeAssignedCount} live
            </span>
          )}
        </button>
      )}

      {isOpen && (
        <div
          role="dialog"
          aria-label={headerTitle}
          style={{
            position: "fixed",
            bottom: "20px",
            right: "20px",
            width: "min(430px, calc(100vw - 24px))",
            maxHeight: "min(84vh, 700px)",
            zIndex: 1250,
            display: "flex",
            flexDirection: "column",
            borderRadius: "16px",
            border: "1px solid var(--border)",
            backgroundColor: "var(--bg-card)",
            boxShadow: "0 20px 50px rgba(0, 0, 0, 0.26)",
            overflow: "hidden",
          }}
        >
          {/* Floating Popup Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
              padding: "13px 16px",
              backgroundColor: "var(--primary)",
              color: "var(--text-active-item)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
              <div
                style={{
                  width: "34px",
                  height: "34px",
                  borderRadius: "10px",
                  backgroundColor: "rgba(255, 255, 255, 0.16)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <MessageSquare size={17} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: "0.88rem",
                    fontWeight: "800",
                    lineHeight: 1.2,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {headerTitle}
                </div>
                <div
                  style={{
                    fontSize: "0.7rem",
                    opacity: 0.85,
                    marginTop: "2px",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {headerSubtitle}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close delivery chat popup"
              style={{
                width: "30px",
                height: "30px",
                borderRadius: "8px",
                border: "none",
                backgroundColor: "rgba(255, 255, 255, 0.16)",
                color: "var(--text-active-item)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              <X size={16} />
            </button>
          </div>

          {/* Shipment Selector */}
          <div
            style={{
              padding: "10px 14px",
              borderBottom: "1px solid var(--border)",
              backgroundColor: "var(--bg-app)",
              display: "flex",
              flexDirection: "column",
              gap: "6px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span
                style={{
                  fontSize: "0.68rem",
                  fontWeight: "800",
                  textTransform: "uppercase",
                  color: "var(--text-muted)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                }}
              >
                <Package size={12} /> Shipment Conversation
              </span>
              <span style={{ fontSize: "0.68rem", fontWeight: "700", color: "var(--text-muted)" }}>
                {activeAssignedCount > 0
                  ? `${activeAssignedCount} live`
                  : `${sortedOrders.length} total`}
              </span>
            </div>

            {sortedOrders.length > 0 && (
              <select
                className="form-input"
                value={activeOrder?.id || ""}
                onChange={(e) => setPickedOrderId(Number(e.target.value))}
                style={{
                  fontSize: "0.78rem",
                  fontWeight: "700",
                  padding: "7px 10px",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                {sortedOrders.map((o) => {
                  const agentName = formatAgentName(o);
                  const partyTag = !isAgentViewer ? getUserPartyTag(o, user) : "";
                  const partySuffix = partyTag ? ` (${partyTag})` : "";
                  const agentSuffix = agentName ? ` • ${agentName}` : "";
                  return (
                    <option key={o.id} value={o.id}>
                      #{o.orderNumber} • {o.status}
                      {partySuffix}
                      {agentSuffix}
                    </option>
                  );
                })}
              </select>
            )}
          </div>

          {/* Scrollable Chat Panel Body */}
          <div
            style={{
              flex: 1,
              overflowY: "auto",
              padding: "12px",
              backgroundColor: "var(--bg-app)",
            }}
          >
            {!activeOrder ? (
              <div
                style={{
                  padding: "28px 18px",
                  textAlign: "center",
                  borderRadius: "var(--radius-md)",
                  border: "1px dashed var(--border)",
                  backgroundColor: "var(--bg-card)",
                  color: "var(--text-muted)",
                  fontSize: "0.8rem",
                  lineHeight: 1.5,
                }}
              >
                <Bot size={26} style={{ marginBottom: "8px", opacity: 0.7 }} />
                <div style={{ fontWeight: "800", color: "var(--text-primary)", marginBottom: "4px" }}>
                  No Shipments Yet
                </div>
                {isAgentViewer
                  ? "Assigned deliveries will appear here so you can chat directly with the sender and receiver."
                  : "Book or receive a shipment first. Once a delivery agent is assigned, you can chat with them live right here."}
              </div>
            ) : (
              <DeliveryChatPanel
                key={activeOrder.id}
                orderId={activeOrder.id}
                orderStatus={activeOrder.status}
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}
