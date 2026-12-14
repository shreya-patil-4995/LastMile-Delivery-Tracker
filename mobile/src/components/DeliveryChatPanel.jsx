import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { io } from "socket.io-client";
import {
  Lock,
  MessageSquare,
  Phone,
  Send,
  Shield,
  User,
} from "lucide-react-native";
import { api, getSocketUrl } from "../utils/api";

const CHANNEL_LABELS = {
  SENDER_AGENT: "Sender ↔ Agent",
  RECEIVER_AGENT: "Receiver ↔ Agent",
  SENDER_RECEIVER: "Sender ↔ Receiver",
};

const formatMsgTime = (iso) => {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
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
  theme,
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
  const socketRef = useRef(null);

  const colors = {
    bgApp: theme?.bgApp || "#f8fafc",
    bgCard: theme?.bgCard || "#ffffff",
    border: theme?.border || "#e4e4e7",
    primary: theme?.primary || "#18181b",
    primaryLight: theme?.primaryLight || "#f4f4f5",
    textPrimary: theme?.textPrimary || "#09090b",
    textSecondary: theme?.textSecondary || "#27272a",
    textMuted: theme?.textMuted || "#71717a",
    textActiveItem: theme?.textActiveItem || "#ffffff",
    failed: theme?.status?.FAILED?.dot || "#dc2626",
  };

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
    let active = true;
    const channelToJoin = activeChannel || chatData?.viewer?.activeChannel;
    if (!orderId || !channelToJoin) return undefined;

    (async () => {
      const token = await AsyncStorage.getItem("token");
      if (!token || !active) return;

      const socket = io(getSocketUrl(), {
        transports: ["websocket", "polling"],
      });
      socketRef.current = socket;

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
          return { ...prev, messages: [...(prev.messages || []), msg] };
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
    })();

    return () => {
      active = false;
      if (socketRef.current) {
        socketRef.current.emit("chat:leave", { orderId, channel: channelToJoin });
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, [orderId, activeChannel, chatData?.viewer?.activeChannel, loadChat]);

  const handleCallPhone = async (phone, name) => {
    const clean = String(phone || "").trim();
    if (!clean) {
      Alert.alert("Unavailable", `No phone number registered for ${name}.`);
      return;
    }
    const url = `tel:${clean}`;
    try {
      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        Alert.alert("Phone Number", `${name}: ${clean}`);
        return;
      }
      await Linking.openURL(url);
    } catch {
      Alert.alert("Phone Number", `${name}: ${clean}`);
    }
  };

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

  const handleSend = () => {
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
    <View
      style={[
        styles.card,
        { backgroundColor: colors.bgCard, borderColor: colors.border },
      ]}
    >
      {/* Admin-only header */}
      {isAdminAudit && (
        <View style={[styles.headerRow, { borderBottomColor: colors.border }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
            <MessageSquare size={15} color={colors.primary} />
            <Text style={{ fontSize: 13, fontWeight: "800", color: colors.textPrimary }}>
              {title}
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Shield size={12} color={colors.textMuted} />
            <Text style={{ fontSize: 10, color: colors.textMuted, fontWeight: "600" }}>
              Read-Only Audit
            </Text>
          </View>
        </View>
      )}

      {/* 1-on-1 Channel Switcher */}
      {!isAdminAudit && tabs.length > 0 && (
        <View
          style={[
            styles.tabSwitchRow,
            { backgroundColor: colors.bgApp, borderColor: colors.border },
          ]}
        >
          {tabs.map((tab) => {
            const active = resolvedChannel === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                activeOpacity={0.85}
                onPress={() => setActiveChannel(tab.key)}
                style={[
                  styles.tabBtn,
                  active && { backgroundColor: colors.primary },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: active ? "800" : "600",
                    color: active ? colors.textActiveItem : colors.textMuted,
                  }}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Clean Contact Header */}
      {!isAdminAudit && (
        <View
          style={[
            styles.contactRow,
            { backgroundColor: colors.bgApp, borderColor: colors.border },
          ]}
        >
          <View style={[styles.avatarCircle, { backgroundColor: colors.primary }]}>
            <User size={15} color={colors.textActiveItem} />
          </View>
          <View style={{ flex: 1 }}>
            <Text
              style={{ fontSize: 13, fontWeight: "800", color: colors.textPrimary }}
              numberOfLines={1}
            >
              {contact.name}
            </Text>
            <Text style={{ fontSize: 11, color: colors.textMuted }} numberOfLines={1}>
              {contact.phone ? `${contact.subtitle} • ${contact.phone}` : contact.subtitle}
            </Text>
          </View>
          {!!contact.phone && (
            <TouchableOpacity
              onPress={() => handleCallPhone(contact.phone, contact.name)}
              style={[
                styles.callBtn,
                { backgroundColor: colors.bgCard, borderColor: colors.border },
              ]}
            >
              <Phone size={12} color={colors.primary} />
              <Text style={{ fontSize: 11, fontWeight: "700", color: colors.primary }}>
                Call
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {!!error && (
        <View style={{ padding: 8, borderRadius: 8, backgroundColor: "rgba(239,68,68,0.1)" }}>
          <Text style={{ fontSize: 11, fontWeight: "600", color: colors.failed }}>{error}</Text>
        </View>
      )}

      {/* Chat Bubbles Area */}
      {isAgentChannelUnassigned ? (
        <View
          style={[
            styles.emptyNotice,
            { backgroundColor: colors.bgApp, borderColor: colors.border },
          ]}
        >
          <Text style={{ fontSize: 12, color: colors.textMuted, textAlign: "center" }}>
            No delivery agent assigned yet. Switch to the{" "}
            <Text style={{ fontWeight: "800", color: colors.textPrimary }}>
              {viewerRole === "SENDER" ? "Receiver" : "Sender"}
            </Text>{" "}
            tab to message directly.
          </Text>
        </View>
      ) : (
        <View
          style={[
            styles.threadBox,
            { backgroundColor: colors.bgApp, borderColor: colors.border },
          ]}
        >
          {loading && messages.length === 0 ? (
            <View style={{ paddingVertical: 20, alignItems: "center" }}>
              <ActivityIndicator size="small" color={colors.primary} />
            </View>
          ) : messages.length === 0 ? (
            <Text
              style={{
                fontSize: 12,
                color: colors.textMuted,
                textAlign: "center",
                paddingVertical: 20,
              }}
            >
              {isAdminAudit
                ? "No chat messages recorded for this shipment."
                : `No messages yet. Start chatting with ${contact.name}!`}
            </Text>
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
                <View
                  key={m.id}
                  style={[
                    styles.msgBubble,
                    {
                      alignSelf: isOwn ? "flex-end" : "flex-start",
                      backgroundColor: isOwn ? colors.primary : colors.bgCard,
                      borderColor: colors.border,
                      borderWidth: isOwn ? 0 : 1,
                    },
                  ]}
                >
                  {(!isOwn || isAdminAudit) && (
                    <Text
                      style={{
                        fontSize: 10,
                        fontWeight: "800",
                        color: isOwn ? colors.textActiveItem : colors.textMuted,
                      }}
                    >
                      {m.senderName}
                      {channelTag}
                    </Text>
                  )}
                  <Text
                    style={{
                      fontSize: 13,
                      color: isOwn ? colors.textActiveItem : colors.textPrimary,
                      lineHeight: 18,
                    }}
                  >
                    {m.content}
                  </Text>
                  <Text
                    style={{
                      fontSize: 9,
                      color: isOwn ? colors.textActiveItem : colors.textMuted,
                      opacity: 0.72,
                      alignSelf: "flex-end",
                    }}
                  >
                    {formatMsgTime(m.createdAt)}
                  </Text>
                </View>
              );
            })
          )}
        </View>
      )}

      {isClosed && (
        <View
          style={[
            styles.noticeRow,
            { backgroundColor: colors.bgApp, borderColor: colors.border },
          ]}
        >
          <Lock size={12} color={colors.textMuted} />
          <Text style={{ fontSize: 10, color: colors.textMuted, flex: 1 }}>
            This delivery chat is closed and archived.
          </Text>
        </View>
      )}

      {viewer?.canSend && !isAgentChannelUnassigned && !isClosed && (
        <>
          <View style={styles.qaWrap}>
            {quickActions.map((qa) => (
              <TouchableOpacity
                key={qa.key}
                disabled={sending}
                onPress={() => sendMessage({ quickActionKey: qa.key, content: qa.message })}
                style={[
                  styles.qaChip,
                  { backgroundColor: colors.bgApp, borderColor: colors.border },
                ]}
              >
                <Text style={{ fontSize: 10, fontWeight: "700", color: colors.textSecondary }}>
                  {qa.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.composerRow}>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.bgApp,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                },
              ]}
              placeholder={`Message ${contact.name}...`}
              placeholderTextColor={colors.textMuted}
              value={draft}
              onChangeText={setDraft}
              editable={!sending}
            />
            <TouchableOpacity
              disabled={sending || !draft.trim()}
              onPress={handleSend}
              style={[
                styles.sendBtn,
                {
                  backgroundColor: colors.primary,
                  opacity: sending || !draft.trim() ? 0.5 : 1,
                },
              ]}
            >
              {sending ? (
                <ActivityIndicator size="small" color={colors.textActiveItem} />
              ) : (
                <Send size={14} color={colors.textActiveItem} />
              )}
            </TouchableOpacity>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 8,
    borderBottomWidth: 1,
    gap: 8,
  },
  tabSwitchRow: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 10,
    padding: 4,
    gap: 6,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  contactRow: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  avatarCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  callBtn: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  emptyNotice: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderRadius: 10,
    padding: 18,
  },
  threadBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    gap: 8,
    minHeight: 160,
  },
  msgBubble: {
    maxWidth: "84%",
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 8,
    gap: 2,
  },
  noticeRow: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  qaWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  qaChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  composerRow: {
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
    fontSize: 13,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
});
