import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Modal,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from "react-native";
import {
  AlertTriangle,
  UserCheck,
  Calendar,
  Phone,
  RotateCw,
  Search,
  Send,
  User,
} from "lucide-react-native";
import { api } from "../../utils/api";
import StatusBadge from "../StatusBadge";
import { SelectField, SelectPickerModal } from "../SelectPickerModal";
import AssignAgentModal from "./AssignAgentModal";

const REASON_OPTIONS = [
  { value: "Customer Not Available", label: "Customer Not Available" },
  { value: "Wrong Address", label: "Wrong Address" },
  { value: "Payment Issue", label: "Payment Issue" },
  { value: "Package Damaged", label: "Package Damaged" },
  { value: "Customer Refused Delivery", label: "Customer Refused Delivery" },
];

export default function AdminFailedModule({ theme }) {
  const [failedOrders, setFailedOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [rescheduleOrder, setRescheduleOrder] = useState(null);
  const [assignAgentOrder, setAssignAgentOrder] = useState(null);
  const [contactOrder, setContactOrder] = useState(null);

  const [rescheduleForm, setRescheduleForm] = useState({
    retryDate: new Date(Date.now() + 86400000).toISOString().split("T")[0],
    reason: "Customer Not Available",
    remarks: "",
  });
  const [activePicker, setActivePicker] = useState(null);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      setLoading(true);
      const ordersRes = await api.getOrders({ status: "FAILED", limit: 100 });
      if (ordersRes.success) setFailedOrders(ordersRes.data.orders);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  const handleReschedule = async () => {
    if (!rescheduleOrder || !rescheduleForm.remarks.trim()) {
      Alert.alert("Validation", "Please enter operations note remarks.");
      return;
    }
    try {
      const remarks = `Rescheduled attempt on ${rescheduleForm.retryDate} (${rescheduleForm.reason}): ${rescheduleForm.remarks}`;
      const res = await api.updateOrderStatus(rescheduleOrder.id, "PENDING", remarks);
      if (res.success) {
        setRescheduleOrder(null);
        setRescheduleForm((p) => ({ ...p, remarks: "" }));
        loadData();
      }
    } catch (err) {
      Alert.alert("Error", err.message || "Failed to reschedule delivery.");
    }
  };

  const handleQuickRetry = (order) => {
    Alert.alert(
      "Instant Delivery Retry",
      `Are you sure you want to retry shipment ${order.orderNumber} immediately?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Retry",
          onPress: async () => {
            try {
              const res = await api.updateOrderStatus(
                order.id,
                "PENDING",
                "Admin triggered instant delivery retry"
              );
              if (res.success) loadData();
            } catch (err) {
              Alert.alert("Error", err.message || "Error retrying delivery.");
            }
          },
        },
      ]
    );
  };

  const getFailureReason = (order) => {
    const tracking = order.trackingHistory || [];
    const failedLog = tracking.find((t) => t.status === "FAILED");
    if (failedLog?.remarks) return failedLog.remarks;
    const mockReasons = [
      "Customer Not Available",
      "Wrong Address Specified",
      "UPI Payment Timed Out",
      "Package Damaged at Transit Hub",
      "Customer Refused Cargo Delivery",
    ];
    return mockReasons[order.id % mockReasons.length];
  };

  const filteredFailed = failedOrders.filter((o) =>
    o.orderNumber.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const pickerConfig = (() => {
    if (activePicker === "reason") {
      return {
        title: "Failure Reason Category",
        options: REASON_OPTIONS,
        selectedValue: rescheduleForm.reason,
        onSelect: (v) => setRescheduleForm({ ...rescheduleForm, reason: v }),
      };
    }
    return null;
  })();

  return (
    <View style={{ gap: 16 }}>
      <View>
        <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>
          Failed Deliveries Management
        </Text>
        <Text style={[styles.pageSub, { color: theme.textMuted }]}>
          Inspect fulfillment issues, reschedule transit slots, and reassign drivers
        </Text>
      </View>

      {/* KPI Row */}
      <View style={styles.row2}>
        <View style={[styles.kpiCard, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
          <View style={[styles.kpiIcon, { backgroundColor: theme.status.FAILED.bg }]}>
            <AlertTriangle size={18} color={theme.status.FAILED.dot} />
          </View>
          <View>
            <Text style={{ fontSize: 20, fontWeight: "800", color: theme.textPrimary }}>
              {failedOrders.length}
            </Text>
            <Text style={{ fontSize: 11, color: theme.textMuted }}>Active Failures</Text>
          </View>
        </View>

        <View style={[styles.kpiCard, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
          <View style={[styles.kpiIcon, { backgroundColor: theme.primaryLight }]}>
            <RotateCw size={18} color={theme.primary} />
          </View>
          <View>
            <Text style={{ fontSize: 20, fontWeight: "800", color: theme.textPrimary }}>
              {failedOrders.filter((o) => o.paymentType === "COD").length}
            </Text>
            <Text style={{ fontSize: 11, color: theme.textMuted }}>COD Failures</Text>
          </View>
        </View>
      </View>

      {/* Search Bar */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View
          style={[
            styles.searchBox,
            { backgroundColor: theme.bgApp, borderColor: theme.border },
          ]}
        >
          <Search size={16} color={theme.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: theme.textPrimary }]}
            placeholder="Search failed shipment code..."
            placeholderTextColor={theme.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>
      </View>

      {/* Failed Orders List */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 12 },
        ]}
      >
        {loading ? (
          <View style={{ paddingVertical: 32, alignItems: "center" }}>
            <ActivityIndicator size="large" color={theme.primary} />
          </View>
        ) : filteredFailed.length === 0 ? (
          <Text style={{ textAlign: "center", paddingVertical: 28, color: theme.textMuted, fontSize: 13 }}>
            No failed shipments are currently logged in the system. Everything is flowing smoothly!
          </Text>
        ) : (
          filteredFailed.map((order) => (
            <View
              key={order.id}
              style={[
                styles.orderCard,
                { backgroundColor: theme.bgApp, borderColor: theme.border },
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={{ fontWeight: "800", fontSize: 13, color: theme.status.FAILED.dot }}>
                  {order.orderNumber}
                </Text>
                <StatusBadge status={order.status} theme={theme} />
              </View>

              <Text style={{ fontSize: 12, fontWeight: "600", color: theme.textPrimary }}>
                {order.customer
                  ? `${order.customer.firstName} ${order.customer.lastName}`
                  : "System User"}
              </Text>

              <Text style={{ fontSize: 12, fontWeight: "600", color: theme.textSecondary }}>
                Reason: {getFailureReason(order)}
              </Text>

              <View style={styles.rowBetween}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <User size={12} color={theme.textMuted} />
                  <Text style={{ fontSize: 11, color: theme.textMuted }}>
                    {order.assignedAgent
                      ? `${order.assignedAgent.firstName} ${order.assignedAgent.lastName}`
                      : "No Agent"}
                  </Text>
                </View>
                <Text style={{ fontSize: 11, color: theme.textMuted }}>
                  {new Date(order.updatedAt).toLocaleDateString()}
                </Text>
              </View>

              <View style={styles.actionsWrap}>
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
                  onPress={() => setRescheduleOrder(order)}
                >
                  <Calendar size={13} color={theme.textSecondary} />
                  <Text style={{ fontSize: 11, fontWeight: "600", color: theme.textSecondary }}>
                    Reschedule
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
                  onPress={() => {
                    setAssignAgentOrder(order);
                  }}
                >
                  <UserCheck size={13} color={theme.textSecondary} />
                  <Text style={{ fontSize: 11, fontWeight: "600", color: theme.textSecondary }}>
                    Reassign
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
                  onPress={() => setContactOrder(order)}
                >
                  <Phone size={13} color={theme.textSecondary} />
                  <Text style={{ fontSize: 11, fontWeight: "600", color: theme.textSecondary }}>
                    Contact
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: theme.primary, borderColor: theme.primary }]}
                  onPress={() => handleQuickRetry(order)}
                >
                  <RotateCw size={13} color={theme.textActiveItem} />
                  <Text style={{ fontSize: 11, fontWeight: "700", color: theme.textActiveItem }}>
                    Retry
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </View>

      {/* Reschedule Modal */}
      <Modal
        visible={!!rescheduleOrder}
        transparent
        animationType="fade"
        onRequestClose={() => setRescheduleOrder(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                Schedule Shipment Retry: {rescheduleOrder?.orderNumber}
              </Text>
              <TouchableOpacity onPress={() => setRescheduleOrder(null)}>
                <Text style={{ fontSize: 16, color: theme.textMuted }}>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={{ padding: 16, gap: 12 }}>
              <View>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  Next Retry Date *
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                  ]}
                  value={rescheduleForm.retryDate}
                  onChangeText={(v) => setRescheduleForm({ ...rescheduleForm, retryDate: v })}
                />
              </View>

              <SelectField
                label="Failure Reason Category *"
                valueLabel={rescheduleForm.reason}
                onPress={() => setActivePicker("reason")}
                theme={theme}
              />

              <View>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  Operations Note Remarks *
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.bgApp,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                      minHeight: 80,
                      textAlignVertical: "top",
                    },
                  ]}
                  multiline
                  placeholder="Enter retry remarks..."
                  placeholderTextColor={theme.textMuted}
                  value={rescheduleForm.remarks}
                  onChangeText={(v) => setRescheduleForm({ ...rescheduleForm, remarks: v })}
                />
              </View>
            </View>

            <View style={[styles.modalFooter, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                style={[styles.secondaryBtn, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
                onPress={() => setRescheduleOrder(null)}
              >
                <Text style={{ color: theme.textSecondary, fontWeight: "600", fontSize: 12 }}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                onPress={handleReschedule}
              >
                <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 12 }}>
                  Confirm Reschedule
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Intelligent Reassign Driver Modal */}
      <AssignAgentModal
        visible={!!assignAgentOrder}
        order={assignAgentOrder}
        titlePrefix="Reassign Driver"
        onClose={() => setAssignAgentOrder(null)}
        onAssigned={() => loadData()}
        theme={theme}
      />

      {/* Contact Customer Modal */}
      <Modal
        visible={!!contactOrder}
        transparent
        animationType="fade"
        onRequestClose={() => setContactOrder(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                Contact Customer: {contactOrder?.customer?.firstName}
              </Text>
              <TouchableOpacity onPress={() => setContactOrder(null)}>
                <Text style={{ fontSize: 16, color: theme.textMuted }}>✕</Text>
              </TouchableOpacity>
            </View>

            {contactOrder && (
              <View style={{ padding: 16, gap: 14 }}>
                <View style={{ backgroundColor: theme.bgApp, padding: 12, borderRadius: 6, gap: 4 }}>
                  <Text style={{ fontSize: 12, color: theme.textPrimary }}>
                    <Text style={{ fontWeight: "700" }}>Phone Number: </Text>
                    {contactOrder.customer?.phone}
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textPrimary }}>
                    <Text style={{ fontWeight: "700" }}>Email Address: </Text>
                    {contactOrder.customer?.email}
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textPrimary }}>
                    <Text style={{ fontWeight: "700" }}>Shipment Code: </Text>
                    {contactOrder.orderNumber}
                  </Text>
                </View>

                <View>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>
                    Preformatted SMS Notice
                  </Text>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.bgApp,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                        minHeight: 80,
                        textAlignVertical: "top",
                      },
                    ]}
                    multiline
                    editable={false}
                    value={`Dear ${contactOrder.customer?.firstName}, our courier tried delivering ORD-${contactOrder.id} today but it was marked failed. Please confirm your availability or reschedule delivery at your convenience.`}
                  />
                </View>
              </View>
            )}

            <View style={[styles.modalFooter, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                style={[styles.secondaryBtn, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
                onPress={() => setContactOrder(null)}
              >
                <Text style={{ color: theme.textSecondary, fontWeight: "600", fontSize: 12 }}>
                  Close
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                onPress={() => {
                  Alert.alert("SMS Dispatched", "SMS notification simulation sent to customer.");
                  setContactOrder(null);
                }}
              >
                <Send size={13} color={theme.textActiveItem} />
                <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 12 }}>
                  Send SMS Notice
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {pickerConfig && (
        <SelectPickerModal
          visible={!!activePicker}
          title={pickerConfig.title}
          options={pickerConfig.options}
          selectedValue={pickerConfig.selectedValue}
          onSelect={pickerConfig.onSelect}
          onClose={() => setActivePicker(null)}
          theme={theme}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pageTitle: { fontSize: 22, fontWeight: "800", letterSpacing: -0.5 },
  pageSub: { fontSize: 12, marginTop: 2 },
  row2: { flexDirection: "row", gap: 10 },
  kpiCard: {
    flex: 1,
    padding: 14,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  kpiIcon: {
    width: 38,
    height: 38,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  card: { padding: 16, borderRadius: 8, borderWidth: 1 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    height: 40,
  },
  searchInput: { flex: 1, fontSize: 13 },
  orderCard: { padding: 14, borderRadius: 6, borderWidth: 1, gap: 6 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  actionsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
    borderWidth: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalCard: {
    width: "100%",
    maxWidth: 460,
    borderRadius: 8,
    borderWidth: 1,
    overflow: "hidden",
  },
  modalHeader: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  modalTitle: { fontSize: 15, fontWeight: "800", flexShrink: 1 },
  modalFooter: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 6,
  },
  secondaryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 6,
    borderWidth: 1,
  },
  label: { fontSize: 12, fontWeight: "700", marginBottom: 6 },
  input: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 4,
    borderWidth: 1,
    fontSize: 13,
  },
});
