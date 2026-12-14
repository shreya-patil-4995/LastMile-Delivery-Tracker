import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import { Lock, MessageSquare, Phone, Send, Shield, User } from "lucide-react";
import { api } from "../utils/api";

const SOCKET_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5000/api"
).replace(/\/api\/?$/, "");

const formatMsgTime = (iso) => {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

const CHANNEL_LABELS = {
  SENDER_AGENT: "Sender ↔ Agent",
  RECEIVER_AGENT: "Receiver ↔ Agent",
  SENDER_RECEIVER: "Sender ↔ Receiver",
};

function getChannelTabsForRole(participantRole) {
  switch (String(participantRole || "").toUpperCase()) {
    case "SENDER":
      return [
        { key: "SENDER_AGENT", label: "Delivery Agent" },
        { key: "SENDER_RECEIVER", label: "Receiver" },
      ];
    case "RECEIVER":
      return [
        { key: "RECEIVER_AGENT", label: "Delivery Agent" },
        { key: "SENDER_RECEIVER", label: "Sender" },
      ];
    case "AGENT":
      return [
        { key: "SENDER_AGENT", label: "Sender" },
        { key: "RECEIVER_AGENT", label: "Receiver" },
      ];
    default:
      return [];
  }
}

function getContactForChannel({ viewerRole, channel, participants }) {
  if (!participants) return { name: "Participant", subtitle: "", phone: "" };

  // Phone visibility rule:
  // - Sender & Receiver sides show ONLY the Delivery Agent's phone number.
  // - Delivery Agent side shows Sender & Receiver phone numbers.
  if (viewerRole === "SENDER") {
    if (channel === "SENDER_RECEIVER") {
      return {
        name: participants.receiver?.name || "Receiver",
        subtitle: "Package Receiver",
        phone: "",
      };
    }
    return {
      name: participants.agent?.name || "Delivery Agent",
      subtitle: participants.agent?.vehicleType
        ? `Delivery Agent • ${participants.agent.vehicleType}`
        : participants.agent
          ? "Assigned Delivery Agent"
          : "Waiting for agent assignment",
      phone: participants.agent?.phone || "",
    };
  }

  if (viewerRole === "RECEIVER") {
    if (channel === "SENDER_RECEIVER") {
      return {
        name: participants.sender?.name || "Sender",
        subtitle: "Package Sender",
        phone: "",
      };
    }
    return {
      name: participants.agent?.name || "Delivery Agent",
      subtitle: participants.agent?.vehicleType
        ? `Delivery Agent • ${participants.agent.vehicleType}`
        : participants.agent
          ? "Assigned Delivery Agent"
          : "Waiting for agent assignment",
      phone: participants.agent?.phone || "",
    };
  }

  if (viewerRole === "AGENT") {
    if (channel === "RECEIVER_AGENT") {
      return {
        name: participants.receiver?.name || "Receiver",
        subtitle: "Package Receiver",
        phone: participants.receiver?.phone || "",
      };
    }
    return {
      name: participants.sender?.name || "Sender",
      subtitle: "Package Sender",
      phone: participants.sender?.phone || "",
    };
  }

  return { name: "Audit Log", subtitle: "All 1-on-1 channels", phone: "" };
}

export default function DeliveryChatPanel({
  orderId,
  orderStatus = "",
  title = "Delivery Chat",
}) {
  const [chatData, setChatData] = useState(null);
  const [activeChannel, setActiveChannel] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const messagesEndRef = useRef(null);

  // Reset selected tab when switching to a different order
  useEffect(() => {
    setActiveChannel(null);
    setChatData(null);
    setError("");
  }, [orderId]);

  const loadChat = useCallback(
    async (channelOverride = activeChannel) => {
      if (!orderId) return;
      setLoading(true);
      setError("");
      try {
        const res = await api.getOrderChat(orderId, channelOverride);
        if (res?.success) {
          setChatData(res.data);
          if (!channelOverride && res.data?.viewer?.activeChannel) {
            setActiveChannel(res.data.viewer.activeChannel);
          }
        }
      } catch (err) {
        setError(err.message || "Unable to load chat.");
      } finally {
        setLoading(false);
      }
    },
    [orderId, activeChannel]
  );

  useEffect(() => {
    loadChat(activeChannel);
  }, [loadChat, activeChannel, orderStatus]);

  useEffect(() => {
    const channelToJoin = activeChannel || chatData?.viewer?.activeChannel;
    if (!orderId || !channelToJoin) return;
    const token = localStorage.getItem("token");
    if (!token) return;

    const socket = io(SOCKET_BASE_URL, {
      transports: ["websocket", "polling"],
    });

    socket.on("connect", () => {
      socket.emit("chat:join", { orderId, token, channel: channelToJoin });
    });

    socket.on("chat:message", (msg) => {
      if (Number(msg?.orderId) !== Number(orderId)) return;
      if (channelToJoin !== "ALL" && msg?.channel && msg.channel !== channelToJoin) return;
      if (channelToJoin !== "ALL" && msg?.messageType === "SYSTEM") return;

      setChatData((prev) => {
        if (!prev) return prev;
        const exists = (prev.messages || []).some((m) => m.id === msg.id);
        if (exists) return prev;
        return {
          ...prev,
          messages: [...(prev.messages || []), msg],
        };
      });
    });

    socket.on("chat:session", (payload) => {
      if (Number(payload?.orderId) === Number(orderId)) {
        loadChat(channelToJoin);
      }
    });

    socket.on("order:status", (payload) => {
      if (Number(payload?.orderId) === Number(orderId)) {
        loadChat(channelToJoin);
      }
    });

    return () => {
      socket.emit("chat:leave", { orderId, channel: channelToJoin });
      socket.disconnect();
    };
  }, [orderId, activeChannel, chatData?.viewer?.activeChannel, loadChat]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [chatData?.messages?.length]);

  const resolvedChannel = activeChannel || chatData?.viewer?.activeChannel || "SENDER_AGENT";

  const sendMessage = async ({ content = "", quickActionKey = null }) => {
    if (sending) return;
    setError("");
    try {
      setSending(true);
      const res = await api.postOrderChatMessage(orderId, {
        content,
        quickActionKey,
        channel: resolvedChannel,
      });
      if (res?.success && res.data) {
        if (!quickActionKey) setDraft("");
        setChatData((prev) => {
          if (!prev) return prev;
          const exists = (prev.messages || []).some((m) => m.id === res.data.id);
          return exists
            ? prev
            : { ...prev, messages: [...(prev.messages || []), res.data] };
        });
      }
    } catch (err) {
      setError(err.message || "Failed to send message.");
    } finally {
      setSending(false);
    }
  };

  const handleSend = (e) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    sendMessage({ content: trimmed });
  };

  const viewer = chatData?.viewer;
  const participants = chatData?.participants;
  const session = chatData?.session;
  const messages = chatData?.messages || [];
  const quickActions = chatData?.quickActions || [];

  const viewerRole = String(viewer?.participantRole || "").toUpperCase();
  const isAdminAudit = Boolean(viewer?.isAdminAudit);
  const tabs = useMemo(() => getChannelTabsForRole(viewerRole), [viewerRole]);
  const contact = useMemo(
    () => getContactForChannel({ viewerRole, channel: resolvedChannel, participants }),
    [viewerRole, resolvedChannel, participants]
  );

  const isClosed = Boolean(session?.isArchived || session?.status === "CLOSED");
  const isAgentChannelUnassigned =
    !isAdminAudit &&
    resolvedChannel !== "SENDER_RECEIVER" &&
    !participants?.agent &&
    !isClosed;

  if (!orderId) return null;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "10px",
        backgroundColor: "var(--bg-card)",
        border: "1px solid var(--border)",
        borderRadius: "12px",
        padding: "12px",
      }}
    >
      {/* Admin-only header */}
      {isAdminAudit && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingBottom: "8px",
            borderBottom: "1px solid var(--border)",
            fontSize: "0.78rem",
            fontWeight: "800",
            color: "var(--text-primary)",
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
            <MessageSquare size={15} className="text-primary" /> {title}
          </span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              fontSize: "0.68rem",
              fontWeight: "600",
              color: "var(--text-muted)",
            }}
          >
            <Shield size={12} /> Read-Only Audit
          </span>
        </div>
      )}

      {/* 1-on-1 Channel Switcher Tabs */}
      {!isAdminAudit && tabs.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: "6px",
            padding: "4px",
            borderRadius: "10px",
            backgroundColor: "var(--bg-app)",
            border: "1px solid var(--border)",
          }}
        >
          {tabs.map((tab) => {
            const active = resolvedChannel === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveChannel(tab.key)}
                style={{
                  padding: "7px 10px",
                  borderRadius: "8px",
                  border: "none",
                  cursor: "pointer",
                  fontSize: "0.75rem",
                  fontWeight: active ? "800" : "600",
                  backgroundColor: active ? "var(--primary)" : "transparent",
                  color: active ? "var(--text-active-item)" : "var(--text-muted)",
                  transition: "all 0.15s ease",
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Clean Contact Header (Name + Role-appropriate Call button) */}
      {!isAdminAudit && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
            padding: "9px 11px",
            borderRadius: "10px",
            backgroundColor: "var(--bg-app)",
            border: "1px solid var(--border)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "9px", minWidth: 0 }}>
            <div
              style={{
                width: "32px",
                height: "32px",
                borderRadius: "999px",
                backgroundColor: "var(--primary)",
                color: "var(--text-active-item)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <User size={15} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: "0.82rem",
                  fontWeight: "800",
                  color: "var(--text-primary)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {contact.name}
              </div>
              <div
                style={{
                  fontSize: "0.69rem",
                  color: "var(--text-muted)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {contact.phone ? `${contact.subtitle} • ${contact.phone}` : contact.subtitle}
              </div>
            </div>
          </div>

          {contact.phone && (
            <a
              href={`tel:${contact.phone}`}
              className="btn btn-secondary"
              style={{
                padding: "5px 10px",
                fontSize: "0.72rem",
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                textDecoration: "none",
                borderRadius: "999px",
                flexShrink: 0,
              }}
              title={`Call ${contact.name}`}
            >
              <Phone size={12} className="text-primary" /> Call
            </a>
          )}
        </div>
      )}

      {error && (
        <div
          style={{
            padding: "8px 10px",
            borderRadius: "8px",
            backgroundColor: "rgba(239, 68, 68, 0.1)",
            color: "var(--status-failed)",
            fontSize: "0.73rem",
            fontWeight: "600",
          }}
        >
          {error}
        </div>
      )}

      {/* Clean Chat Bubbles Area */}
      {isAgentChannelUnassigned ? (
        <div
          style={{
            padding: "22px 14px",
            borderRadius: "10px",
            border: "1px dashed var(--border)",
            backgroundColor: "var(--bg-app)",
            fontSize: "0.75rem",
            color: "var(--text-muted)",
            textAlign: "center",
            lineHeight: 1.5,
          }}
        >
          No delivery agent assigned yet. Switch to the{" "}
          <strong>{viewerRole === "SENDER" ? "Receiver" : "Sender"}</strong> tab to message directly.
        </div>
      ) : (
        <div
          style={{
            height: "240px",
            overflowY: "auto",
            padding: "10px",
            borderRadius: "10px",
            backgroundColor: "var(--bg-app)",
            border: "1px solid var(--border)",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          {loading && messages.length === 0 ? (
            <div style={{ margin: "auto", fontSize: "0.75rem", color: "var(--text-muted)" }}>
              Loading messages...
            </div>
          ) : messages.length === 0 ? (
            <div
              style={{
                margin: "auto",
                fontSize: "0.75rem",
                color: "var(--text-muted)",
                textAlign: "center",
                padding: "16px",
              }}
            >
              {isAdminAudit
                ? "No chat messages recorded for this shipment."
                : `No messages yet. Start chatting with ${contact.name}!`}
            </div>
          ) : (
            messages.map((m) => {
              const isOwn =
                !isAdminAudit &&
                viewer?.userId &&
                Number(m.senderUserId) === Number(viewer.userId);
              const channelTag =
                isAdminAudit && m.channel && CHANNEL_LABELS[m.channel]
                  ? ` • ${CHANNEL_LABELS[m.channel]}`
                  : "";

              return (
                <div
                  key={m.id}
                  style={{
                    alignSelf: isOwn ? "flex-end" : "flex-start",
                    maxWidth: "82%",
                    padding: "8px 11px",
                    borderRadius: isOwn ? "14px 14px 4px 14px" : "14px 14px 14px 4px",
                    backgroundColor: isOwn ? "var(--primary)" : "var(--bg-card)",
                    color: isOwn ? "var(--text-active-item)" : "var(--text-primary)",
                    border: isOwn ? "none" : "1px solid var(--border)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "3px",
                  }}
                >
                  {(!isOwn || isAdminAudit) && (
                    <div
                      style={{
                        fontSize: "0.64rem",
                        fontWeight: "800",
                        opacity: 0.78,
                      }}
                    >
                      {m.senderName}
                      {channelTag}
                    </div>
                  )}
                  <div style={{ fontSize: "0.8rem", lineHeight: 1.4, wordBreak: "break-word" }}>
                    {m.content}
                  </div>
                  <div
                    style={{
                      fontSize: "0.61rem",
                      opacity: 0.7,
                      alignSelf: "flex-end",
                    }}
                  >
                    {formatMsgTime(m.createdAt)}
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>
      )}

      {/* Closed state footer */}
      {isClosed && (
        <div
          style={{
            padding: "7px 10px",
            borderRadius: "8px",
            backgroundColor: "var(--bg-app)",
            border: "1px solid var(--border)",
            fontSize: "0.7rem",
            color: "var(--text-muted)",
            display: "flex",
            alignItems: "center",
            gap: "6px",
          }}
        >
          <Lock size={12} /> This delivery chat is closed and archived.
        </div>
      )}

      {/* Quick Reply Pills + Composer */}
      {viewer?.canSend && !isAgentChannelUnassigned && !isClosed && (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {quickActions.map((qa) => (
              <button
                key={qa.key}
                type="button"
                className="btn btn-secondary"
                disabled={sending}
                onClick={() => sendMessage({ quickActionKey: qa.key, content: qa.message })}
                style={{ fontSize: "0.68rem", padding: "4px 9px", borderRadius: "999px" }}
              >
                {qa.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSend} style={{ display: "flex", gap: "8px" }}>
            <input
              type="text"
              className="form-input"
              placeholder={`Message ${contact.name}...`}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={sending}
              style={{
                flex: 1,
                fontSize: "0.8rem",
                borderRadius: "999px",
                padding: "8px 14px",
              }}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={sending || !draft.trim()}
              style={{
                padding: "8px 14px",
                fontSize: "0.76rem",
                borderRadius: "999px",
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
              }}
            >
              <Send size={13} />
            </button>
          </form>
        </>
      )}
    </div>
  );
}
