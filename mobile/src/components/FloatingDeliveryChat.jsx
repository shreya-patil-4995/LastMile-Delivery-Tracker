import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from "react-native";
import {
  Bot,
  MessageSquare,
  Package,
  X,
  ChevronDown,
  Check,
} from "lucide-react-native";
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
  theme,
  orders = [],
  selectedOrderId = null,
  viewerRole = "CUSTOMER",
  user = null,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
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
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => {
            setPickerOpen(false);
            setIsOpen(true);
          }}
          style={[
            styles.fab,
            {
              backgroundColor: theme.primary,
              borderColor: theme.border,
            },
          ]}
        >
          <View style={styles.fabIconWrap}>
            <Bot size={16} color={theme.textActiveItem} />
          </View>
          <Text style={[styles.fabLabel, { color: theme.textActiveItem }]}>
            {launcherLabel}
          </Text>
          {activeAssignedCount > 0 && (
            <View style={styles.liveBadge}>
              <Text style={styles.liveBadgeText}>{activeAssignedCount} live</Text>
            </View>
          )}
        </TouchableOpacity>
      )}

      <Modal
        visible={isOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View
            style={[
              styles.popupCard,
              {
                backgroundColor: theme.bgApp,
                borderColor: theme.border,
              },
            ]}
          >
            {/* Header */}
            <View style={[styles.popupHeader, { backgroundColor: theme.primary }]}>
              <View style={styles.headerLeft}>
                <View style={styles.headerIconBox}>
                  <MessageSquare size={17} color={theme.textActiveItem} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={[styles.headerTitle, { color: theme.textActiveItem }]}
                    numberOfLines={1}
                  >
                    {headerTitle}
                  </Text>
                  <Text
                    style={[styles.headerSubtitle, { color: theme.textActiveItem }]}
                    numberOfLines={1}
                  >
                    {headerSubtitle}
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                onPress={() => setIsOpen(false)}
                style={styles.closeBtn}
                accessibilityLabel="Close delivery chat popup"
              >
                <X size={17} color={theme.textActiveItem} />
              </TouchableOpacity>
            </View>

            {/* Shipment Selector */}
            <View
              style={[
                styles.selectorBar,
                { backgroundColor: theme.bgCard, borderBottomColor: theme.border },
              ]}
            >
              <View style={styles.selectorTopRow}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Package size={12} color={theme.textMuted} />
                  <Text style={[styles.selectorLabel, { color: theme.textMuted }]}>
                    SHIPMENT CONVERSATION
                  </Text>
                </View>
                <Text style={[styles.selectorCount, { color: theme.textMuted }]}>
                  {activeAssignedCount > 0
                    ? `${activeAssignedCount} live`
                    : `${sortedOrders.length} total`}
                </Text>
              </View>

              {sortedOrders.length > 0 && activeOrder && (
                <>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => setPickerOpen((prev) => !prev)}
                    style={[
                      styles.selectorBtn,
                      { backgroundColor: theme.bgApp, borderColor: theme.border },
                    ]}
                  >
                    <Text
                      style={[styles.selectorBtnText, { color: theme.textPrimary }]}
                      numberOfLines={1}
                    >
                      #{activeOrder.orderNumber} • {activeOrder.status}
                      {activePartyTag ? ` (${activePartyTag})` : ""}
                      {activeAgentName ? ` • ${activeAgentName}` : ""}
                    </Text>
                    <ChevronDown size={15} color={theme.textMuted} />
                  </TouchableOpacity>

                  {pickerOpen && (
                    <ScrollView
                      style={[
                        styles.pickerDropdown,
                        { backgroundColor: theme.bgApp, borderColor: theme.border },
                      ]}
                      nestedScrollEnabled
                    >
                      {sortedOrders.map((o) => {
                        const selected = Number(o.id) === Number(activeOrder.id);
                        const agentName = formatAgentName(o);
                        const partyTag = !isAgentViewer ? getUserPartyTag(o, user) : "";
                        return (
                          <TouchableOpacity
                            key={o.id}
                            onPress={() => {
                              setPickedOrderId(o.id);
                              setPickerOpen(false);
                            }}
                            style={[
                              styles.pickerItem,
                              { borderBottomColor: theme.border },
                              selected && { backgroundColor: theme.primaryLight },
                            ]}
                          >
                            <Text
                              style={{
                                flex: 1,
                                fontSize: 12,
                                fontWeight: selected ? "800" : "600",
                                color: theme.textPrimary,
                              }}
                              numberOfLines={1}
                            >
                              #{o.orderNumber} • {o.status}
                              {partyTag ? ` (${partyTag})` : ""}
                              {agentName ? ` • ${agentName}` : ""}
                            </Text>
                            {selected && <Check size={14} color={theme.primary} />}
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  )}
                </>
              )}
            </View>

            {/* Chat Panel Body */}
            <ScrollView
              style={styles.popupBody}
              contentContainerStyle={styles.popupBodyContent}
              keyboardShouldPersistTaps="handled"
            >
              {!activeOrder ? (
                <View
                  style={[
                    styles.emptyBox,
                    { backgroundColor: theme.bgCard, borderColor: theme.border },
                  ]}
                >
                  <Bot size={26} color={theme.textMuted} />
                  <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
                    No Shipments Yet
                  </Text>
                  <Text style={[styles.emptyCopy, { color: theme.textMuted }]}>
                    {isAgentViewer
                      ? "Assigned deliveries will appear here so you can chat directly with the sender and receiver."
                      : "Book or receive a shipment first. Once a delivery agent is assigned, you can chat with them live right here."}
                  </Text>
                </View>
              ) : (
                <DeliveryChatPanel
                  key={activeOrder.id}
                  theme={theme}
                  orderId={activeOrder.id}
                  orderStatus={activeOrder.status}
                />
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: "absolute",
    right: 16,
    bottom: 20,
    zIndex: 50,
    elevation: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 11,
    paddingHorizontal: 15,
    borderRadius: 999,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  fabIconWrap: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  fabLabel: {
    fontSize: 13,
    fontWeight: "800",
  },
  liveBadge: {
    backgroundColor: "#10b981",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  liveBadgeText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "800",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.45)",
    justifyContent: "flex-end",
  },
  popupCard: {
    maxHeight: "88%",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    overflow: "hidden",
  },
  popupHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 13,
    gap: 10,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  headerIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 14,
    fontWeight: "800",
  },
  headerSubtitle: {
    fontSize: 11,
    opacity: 0.85,
    marginTop: 2,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  selectorBar: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 6,
  },
  selectorTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  selectorLabel: {
    fontSize: 10,
    fontWeight: "800",
  },
  selectorCount: {
    fontSize: 10,
    fontWeight: "700",
  },
  selectorBtn: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  selectorBtnText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
  },
  pickerDropdown: {
    maxHeight: 170,
    borderWidth: 1,
    borderRadius: 8,
    marginTop: 4,
  },
  pickerItem: {
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderBottomWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  popupBody: {
    flexGrow: 0,
  },
  popupBodyContent: {
    padding: 12,
    paddingBottom: 24,
  },
  emptyBox: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderRadius: 12,
    padding: 24,
    alignItems: "center",
    gap: 8,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: "800",
  },
  emptyCopy: {
    fontSize: 12,
    textAlign: "center",
    lineHeight: 18,
  },
});
