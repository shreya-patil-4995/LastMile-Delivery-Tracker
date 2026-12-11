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
  Search,
  Eye,
  ShoppingBag,
  Ban,
  Plus,
  Building,
  Mail,
  Phone,
  CreditCard,
  User,
} from "lucide-react-native";
import { api } from "../../utils/api";
import StatusBadge from "../StatusBadge";

export default function AdminCustomersModule({
  theme,
  onOpenCreateOrderOnBehalf,
}) {
  const [customers, setCustomers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const [newCustomer, setNewCustomer] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    companyName: "",
    gstNumber: "",
  });
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      setLoading(true);
      const [custRes, ordersRes] = await Promise.all([
        api.getCustomers(),
        api.getOrders({ limit: 1000 }),
      ]);
      if (custRes.success) setCustomers(custRes.data);
      if (ordersRes.success) setOrders(ordersRes.data.orders);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  const getCustomerMetrics = (customerId) => {
    const custOrders = orders.filter((o) => o.customerId === customerId);
    const active = custOrders.filter(
      (o) => o.status !== "DELIVERED" && o.status !== "FAILED"
    ).length;
    const delivered = custOrders.filter((o) => o.status === "DELIVERED").length;
    const failed = custOrders.filter((o) => o.status === "FAILED").length;

    let totalSpend = 0;
    let codCount = 0;
    let prepaidCount = 0;
    let lastDate = "-";

    custOrders.forEach((o) => {
      totalSpend += Number(o.totalAmount) || 0;
      if (o.paymentType === "COD") codCount++;
      else prepaidCount++;
    });

    if (custOrders.length > 0) {
      const dates = custOrders.map((o) => new Date(o.createdAt).getTime());
      lastDate = new Date(Math.max(...dates)).toLocaleDateString();
    }

    const prefPayment =
      codCount > prepaidCount
        ? "COD"
        : prepaidCount > codCount
          ? "Prepaid"
          : custOrders.length > 0
            ? "Prepaid"
            : "-";

    return {
      totalOrders: custOrders.length,
      activeOrders: active,
      deliveredOrders: delivered,
      failedOrders: failed,
      totalSpending: totalSpend,
      preferredPayment: prefPayment,
      lastOrderDate: lastDate,
      history: custOrders,
    };
  };

  const handleCreateCustomer = async () => {
    setErrorMessage("");
    if (
      !newCustomer.firstName.trim() ||
      !newCustomer.lastName.trim() ||
      !newCustomer.email.trim() ||
      !newCustomer.phone.trim()
    ) {
      setErrorMessage("Please enter all required fields.");
      return;
    }

    try {
      const res = await api.createCustomer(newCustomer);
      if (res.success) {
        setCreateOpen(false);
        setNewCustomer({
          firstName: "",
          lastName: "",
          email: "",
          phone: "",
          companyName: "",
          gstNumber: "",
        });
        loadData();
      }
    } catch (err) {
      setErrorMessage(err.message || "Failed to create customer.");
    }
  };

  const handleToggleSuspend = (customer) => {
    Alert.alert(
      "Toggle Customer Status",
      `Are you sure you want to toggle status for ${customer.firstName} ${customer.lastName}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Confirm",
          style: "destructive",
          onPress: async () => {
            try {
              if (customer.isActive) {
                const res = await api.deleteCustomer(customer.id);
                if (res.success) loadData();
              } else {
                const res = await api.updateCustomer(customer.id, {
                  firstName: customer.firstName,
                  lastName: customer.lastName,
                  phone: customer.phone,
                  companyName: customer.customerProfile?.companyName || "",
                  gstNumber: customer.customerProfile?.gstNumber || "",
                  isActive: true,
                });
                if (res.success) loadData();
              }
            } catch (err) {
              Alert.alert("Error", err.message || "Error modifying customer status.");
            }
          },
        },
      ]
    );
  };

  const filteredCustomers = customers.filter((c) => {
    const fullName = `${c.firstName} ${c.lastName}`.toLowerCase();
    const email = (c.email || "").toLowerCase();
    const q = searchQuery.toLowerCase();
    return fullName.includes(q) || email.includes(q);
  });

  return (
    <View style={{ gap: 16 }}>
      <View style={styles.titleSection}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>
            Customer Registry
          </Text>
          <Text style={[styles.pageSub, { color: theme.textMuted }]}>
            Manage client accounts, view logistics logs, and analyze metrics
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
          onPress={() => {
            setErrorMessage("");
            setCreateOpen(true);
          }}
        >
          <Plus size={15} color={theme.textActiveItem} />
          <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 12 }}>
            Add Customer
          </Text>
        </TouchableOpacity>
      </View>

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
            placeholder="Search customer name or email..."
            placeholderTextColor={theme.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>
      </View>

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
        ) : filteredCustomers.length === 0 ? (
          <Text style={{ textAlign: "center", paddingVertical: 28, color: theme.textMuted, fontSize: 13 }}>
            No customers found in database.
          </Text>
        ) : (
          filteredCustomers.map((c) => {
            const metrics = getCustomerMetrics(c.id);
            return (
              <View
                key={c.id}
                style={[
                  styles.custCard,
                  { backgroundColor: theme.bgApp, borderColor: theme.border },
                ]}
              >
                <View style={styles.rowBetween}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                    <User size={14} color={theme.textMuted} />
                    <Text style={{ fontWeight: "800", fontSize: 14, color: theme.textPrimary }}>
                      {c.firstName} {c.lastName}
                    </Text>
                  </View>
                  <StatusBadge
                    status={c.isActive ? "DELIVERED" : "FAILED"}
                    theme={theme}
                  />
                </View>

                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Building size={13} color={theme.textMuted} />
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    {c.customerProfile?.companyName || "Individual"} • {c.isActive ? "Active" : "Suspended"}
                  </Text>
                </View>

                <Text style={{ fontSize: 11, color: theme.textMuted }}>
                  {c.email} • {c.phone}
                </Text>

                <View style={[styles.metricsStrip, { borderColor: theme.border, backgroundColor: theme.bgCard }]}>
                  <MetricPill label="Total" value={metrics.totalOrders} color={theme.textPrimary} theme={theme} />
                  <MetricPill label="Active" value={metrics.activeOrders} color={theme.status.IN_TRANSIT.dot} theme={theme} />
                  <MetricPill label="Delivered" value={metrics.deliveredOrders} color={theme.status.DELIVERED.dot} theme={theme} />
                  <MetricPill label="Failed" value={metrics.failedOrders} color={theme.status.FAILED.dot} theme={theme} />
                </View>

                <View style={styles.rowBetween}>
                  <Text style={{ fontSize: 11, color: theme.textMuted }}>
                    Last Order: {metrics.lastOrderDate}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <TouchableOpacity
                      style={[styles.iconBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
                      onPress={() => {
                        setSelectedCustomer({ ...c, metrics });
                        setProfileOpen(true);
                      }}
                    >
                      <Eye size={15} color={theme.textSecondary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.iconBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
                      onPress={() => onOpenCreateOrderOnBehalf(c.id)}
                    >
                      <ShoppingBag size={15} color={theme.textSecondary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.iconBtn,
                        {
                          backgroundColor: theme.status.FAILED.bg,
                          borderColor: "rgba(239, 68, 68, 0.2)",
                        },
                      ]}
                      onPress={() => handleToggleSuspend(c)}
                    >
                      <Ban size={15} color={theme.status.FAILED.text} />
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            );
          })
        )}
      </View>

      {/* Customer Dossier Modal */}
      <Modal
        visible={profileOpen && !!selectedCustomer}
        transparent
        animationType="fade"
        onRequestClose={() => setProfileOpen(false)}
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
                Customer Dossier: {selectedCustomer?.firstName} {selectedCustomer?.lastName}
              </Text>
              <TouchableOpacity onPress={() => setProfileOpen(false)}>
                <Text style={{ fontSize: 16, color: theme.textMuted }}>✕</Text>
              </TouchableOpacity>
            </View>

            {selectedCustomer && (
              <ScrollView style={{ maxHeight: 470 }} contentContainerStyle={{ padding: 16, gap: 14 }}>
                <View style={[styles.subBox, { borderColor: theme.border, gap: 6 }]}>
                  <Text style={{ fontSize: 13, fontWeight: "700", color: theme.textPrimary }}>
                    Profile Details
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    Company: <Text style={{ fontWeight: "700" }}>{selectedCustomer.customerProfile?.companyName || "N/A"}</Text>
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    GST Number: <Text style={{ fontWeight: "700" }}>{selectedCustomer.customerProfile?.gstNumber || "N/A"}</Text>
                  </Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Mail size={12} color={theme.textMuted} />
                    <Text style={{ fontSize: 12, color: theme.textPrimary }}>{selectedCustomer.email}</Text>
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Phone size={12} color={theme.textMuted} />
                    <Text style={{ fontSize: 12, color: theme.textPrimary }}>{selectedCustomer.phone}</Text>
                  </View>
                </View>

                <View style={[styles.subBox, { backgroundColor: theme.bgApp, borderColor: theme.border, gap: 10 }]}>
                  <Text style={{ fontSize: 13, fontWeight: "700", color: theme.textPrimary }}>
                    Fulfillment Insights
                  </Text>
                  <View style={styles.insightsGrid}>
                    <InsightBox
                      label="Total Spend"
                      value={`₹${selectedCustomer.metrics.totalSpending.toFixed(2)}`}
                      color={theme.primary}
                      theme={theme}
                    />
                    <InsightBox
                      label="Delivery Success"
                      value={`${selectedCustomer.metrics.totalOrders > 0
                        ? Math.round(
                          (selectedCustomer.metrics.deliveredOrders /
                            selectedCustomer.metrics.totalOrders) *
                          100
                        )
                        : 0
                        }%`}
                      color={theme.status.DELIVERED.dot}
                      theme={theme}
                    />
                    <InsightBox
                      label="Pref. Payment"
                      value={selectedCustomer.metrics.preferredPayment}
                      color={theme.textPrimary}
                      icon={<CreditCard size={13} color={theme.textPrimary} />}
                      theme={theme}
                    />
                    <InsightBox
                      label="Active Shipments"
                      value={String(selectedCustomer.metrics.activeOrders)}
                      color={theme.status.IN_TRANSIT.dot}
                      theme={theme}
                    />
                  </View>
                </View>

                <View style={{ gap: 8 }}>
                  <Text style={{ fontSize: 13, fontWeight: "800", color: theme.textPrimary }}>
                    Order History
                  </Text>
                  {selectedCustomer.metrics.history.length === 0 ? (
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      No orders recorded for this customer yet.
                    </Text>
                  ) : (
                    selectedCustomer.metrics.history.map((o) => (
                      <View
                        key={o.id}
                        style={[
                          styles.subBox,
                          { backgroundColor: theme.bgApp, borderColor: theme.border, gap: 4 },
                        ]}
                      >
                        <View style={styles.rowBetween}>
                          <Text style={{ fontWeight: "700", fontSize: 12, color: theme.primary }}>
                            {o.orderNumber}
                          </Text>
                          <StatusBadge status={o.status} theme={theme} />
                        </View>
                        <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                          {o.pickupAddressLine} ➔ {o.dropAddressLine}
                        </Text>
                        <View style={styles.rowBetween}>
                          <Text style={{ fontSize: 11, color: theme.textMuted }}>
                            {o.paymentType} • {new Date(o.createdAt).toLocaleDateString()}
                          </Text>
                          <Text style={{ fontSize: 12, fontWeight: "700", color: theme.textPrimary }}>
                            ₹{Number(o.totalAmount).toFixed(2)}
                          </Text>
                        </View>
                      </View>
                    ))
                  )}
                </View>
              </ScrollView>
            )}

            <View style={[styles.modalFooter, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                onPress={() => {
                  const id = selectedCustomer.id;
                  setProfileOpen(false);
                  onOpenCreateOrderOnBehalf(id);
                }}
              >
                <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 12 }}>
                  Create Order on Behalf
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.secondaryBtn, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
                onPress={() => setProfileOpen(false)}
              >
                <Text style={{ color: theme.textSecondary, fontWeight: "600", fontSize: 12 }}>
                  Close Profile
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Create Customer Modal */}
      <Modal
        visible={createOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCreateOpen(false)}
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
                Register New Customer
              </Text>
              <TouchableOpacity onPress={() => setCreateOpen(false)}>
                <Text style={{ fontSize: 16, color: theme.textMuted }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ padding: 16, gap: 12 }}>
              {!!errorMessage && (
                <View style={[styles.errBox, { backgroundColor: theme.status.FAILED.bg }]}>
                  <Text style={{ color: theme.status.FAILED.text, fontSize: 12, fontWeight: "600" }}>
                    {errorMessage}
                  </Text>
                </View>
              )}

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>First Name *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    value={newCustomer.firstName}
                    onChangeText={(v) => setNewCustomer({ ...newCustomer, firstName: v })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Last Name *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    value={newCustomer.lastName}
                    onChangeText={(v) => setNewCustomer({ ...newCustomer, lastName: v })}
                  />
                </View>
              </View>

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Email Address *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    value={newCustomer.email}
                    onChangeText={(v) => setNewCustomer({ ...newCustomer, email: v })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Phone Number *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    keyboardType="phone-pad"
                    value={newCustomer.phone}
                    onChangeText={(v) => setNewCustomer({ ...newCustomer, phone: v })}
                  />
                </View>
              </View>

              <View>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  Company Name (Optional)
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                  ]}
                  value={newCustomer.companyName}
                  onChangeText={(v) => setNewCustomer({ ...newCustomer, companyName: v })}
                />
              </View>

              <View>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  GST Number (Optional)
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                  ]}
                  value={newCustomer.gstNumber}
                  onChangeText={(v) => setNewCustomer({ ...newCustomer, gstNumber: v })}
                />
              </View>
            </ScrollView>

            <View style={[styles.modalFooter, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                style={[styles.secondaryBtn, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
                onPress={() => setCreateOpen(false)}
              >
                <Text style={{ color: theme.textSecondary, fontWeight: "600", fontSize: 12 }}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                onPress={handleCreateCustomer}
              >
                <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 12 }}>
                  Create Customer
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function MetricPill({ label, value, color, theme }) {
  return (
    <View style={{ alignItems: "center", flex: 1 }}>
      <Text style={{ fontSize: 10, color: theme.textMuted, fontWeight: "700" }}>{label}</Text>
      <Text style={{ fontSize: 13, fontWeight: "800", color }}>{value}</Text>
    </View>
  );
}

function InsightBox({ label, value, color, icon, theme }) {
  return (
    <View
      style={{
        width: "47%",
        flexGrow: 1,
        backgroundColor: theme.bgCard,
        padding: 10,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: theme.border,
      }}
    >
      <Text style={{ fontSize: 11, color: theme.textMuted }}>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
        {icon}
        <Text style={{ fontSize: 15, fontWeight: "800", color }}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  titleSection: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
  },
  pageTitle: { fontSize: 22, fontWeight: "800", letterSpacing: -0.5 },
  pageSub: { fontSize: 12, marginTop: 2 },
  card: { padding: 16, borderRadius: 8, borderWidth: 1 },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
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
  custCard: { padding: 14, borderRadius: 6, borderWidth: 1, gap: 8 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  metricsStrip: {
    flexDirection: "row",
    borderRadius: 6,
    borderWidth: 1,
    paddingVertical: 8,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 4,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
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
    maxWidth: 520,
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
    gap: 10,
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
  subBox: { padding: 12, borderRadius: 6, borderWidth: 1 },
  insightsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  row2: { flexDirection: "row", gap: 10 },
  label: { fontSize: 12, fontWeight: "700", marginBottom: 6 },
  input: {
    width: "100%",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 4,
    borderWidth: 1,
    fontSize: 13,
  },
  errBox: { padding: 10, borderRadius: 4 },
});
