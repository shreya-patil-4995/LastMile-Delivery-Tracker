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
  Image,
} from "react-native";
import {
  Search,
  Eye,
  UserCheck,
  CheckSquare,
  Plus,
  ChevronLeft,
  ChevronRight,
  Compass,
  CheckCircle2,
  User,
  MapPin,
  Scale,
  DollarSign,
  Users,
  Truck,
  Sparkles,
  Edit2,
  Camera,
} from "lucide-react-native";
import { api } from "../../utils/api";
import StatusBadge from "../StatusBadge";
import { SelectField, SelectPickerModal } from "../SelectPickerModal";
import { fetchMapAddressSuggestions } from "../../utils/addressAndVision";
import LiveCameraDimensionModal from "../LiveCameraDimensionModal";
import AssignAgentModal from "./AssignAgentModal";
import AiEtaCard from "../AiEtaCard";
import DeliveryChatPanel from "../DeliveryChatPanel";
import { OBJECT_TYPE_OPTIONS } from "../../utils/objectTypes";

const TRACK_STEPS = [
  { label: "Order Created", key: "PENDING" },
  { label: "Agent Assigned", key: "ASSIGNED" },
  { label: "Picked Up", key: "PICKED_UP" },
  { label: "In Transit", key: "IN_TRANSIT" },
  { label: "Out For Delivery", key: "OUT_FOR_DELIVERY" },
  { label: "Delivered", key: "DELIVERED" },
];

const STATUS_OPTIONS = [
  { value: "", label: "All Statuses" },
  { value: "PENDING", label: "Pending" },
  { value: "ASSIGNED", label: "Assigned" },
  { value: "PICKED_UP", label: "Picked Up" },
  { value: "IN_TRANSIT", label: "In Transit" },
  { value: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
  { value: "DELIVERED", label: "Delivered" },
  { value: "FAILED", label: "Failed" },
];

const OVERRIDE_STATUS_OPTIONS = [
  { value: "PENDING", label: "PENDING (Unassigned)" },
  { value: "ASSIGNED", label: "ASSIGNED (Driver allocated)" },
  { value: "PICKED_UP", label: "PICKED_UP (Received at center)" },
  { value: "IN_TRANSIT", label: "IN_TRANSIT (Between hubs)" },
  { value: "OUT_FOR_DELIVERY", label: "OUT_FOR_DELIVERY (Last-mile courier)" },
  { value: "DELIVERED", label: "DELIVERED (Handed over)" },
  { value: "FAILED", label: "FAILED (Fulfillment failure)" },
];

export default function AdminOrdersModule({
  theme,
  searchQuery,
  setSearchQuery,
  createFormOpen,
  setCreateFormOpen,
  prefilledCustomerId = "",
  failedOnly = false,
}) {
  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);

  const [statusFilter, setStatusFilter] = useState(failedOnly ? "FAILED" : "");
  const [typeFilter, setTypeFilter] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const [customerFilter, setCustomerFilter] = useState("");

  const [customers, setCustomers] = useState([]);

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [trackingOpen, setTrackingOpen] = useState(false);
  const [assignAgentOpen, setAssignAgentOpen] = useState(false);
  const [statusOverrideOpen, setStatusOverrideOpen] = useState(false);
  const [priceEditOpen, setPriceEditOpen] = useState(false);
  const [priceForm, setPriceForm] = useState({ deliveryCharge: "", codCharge: "", remarks: "" });
  const [adminQuote, setAdminQuote] = useState(null);
  const [estimatingQuote, setEstimatingQuote] = useState(false);
  const [geoapifyKey, setGeoapifyKey] = useState("");
  const [pickupCoords, setPickupCoords] = useState(null);
  const [dropCoords, setDropCoords] = useState(null);
  const [pickupSuggestions, setPickupSuggestions] = useState([]);
  const [dropSuggestions, setDropSuggestions] = useState([]);
  const [parcelImageUri, setParcelImageUri] = useState(null);
  const [cameraScannerOpen, setCameraScannerOpen] = useState(false);
  const [visionResult, setVisionResult] = useState(null);

  const [newOrder, setNewOrder] = useState({
    customerId: prefilledCustomerId ? String(prefilledCustomerId) : "",
    senderName: "",
    senderPhone: "",
    senderEmail: "",
    pickupAddress: "",
    receiverName: "",
    receiverPhone: "",
    receiverEmail: "",
    dropAddress: "",
    lengthCm: "",
    widthCm: "",
    heightCm: "",
    actualWeight: "",
    orderType: "B2C",
    objectType: "Other",
    paymentType: "PREPAID",
    customDeliveryCharge: "",
    customCodCharge: "",
  });
  const [overrideStatus, setOverrideStatus] = useState("PENDING");
  const [statusRemarks, setStatusRemarks] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const [activePicker, setActivePicker] = useState(null);

  useEffect(() => {
    if (prefilledCustomerId) {
      setNewOrder((prev) => ({
        ...prev,
        customerId: String(prefilledCustomerId),
      }));
    }
  }, [prefilledCustomerId]);

  useEffect(() => {
    loadDropdowns();
  }, []);

  useEffect(() => {
    loadOrders();
  }, [page, statusFilter, typeFilter, paymentFilter, customerFilter, searchQuery, failedOnly]);

  async function loadDropdowns() {
    try {
      const [custRes, configRes] = await Promise.all([
        api.getCustomers(),
        api.getConfig().catch(() => ({ success: false })),
      ]);
      if (custRes.success) setCustomers(custRes.data);
      if (configRes?.success && configRes.geoapifyApiKey) setGeoapifyKey(configRes.geoapifyApiKey);
    } catch (err) {
      console.error("Error loading dropdowns:", err);
    }
  }

  async function loadOrders() {
    try {
      setLoading(true);
      const params = {
        page,
        limit: 10,
        status: statusFilter || (failedOnly ? "FAILED" : undefined),
        customerId: customerFilter || undefined,
        search: searchQuery || undefined,
      };
      const res = await api.getOrders(params);
      if (res.success) {
        let list = res.data.orders;
        if (typeFilter) list = list.filter((o) => o.orderType === typeFilter);
        if (paymentFilter) list = list.filter((o) => o.paymentType === paymentFilter);
        setOrders(list);
        setTotal(res.data.total);
        setTotalPages(res.data.totalPages);
      }
    } catch (err) {
      console.error("Error loading orders:", err);
    } finally {
      setLoading(false);
    }
  }

  const handleCreateOrder = async () => {
    setErrorMessage("");
    if (
      !newOrder.customerId ||
      !newOrder.senderName.trim() ||
      !newOrder.senderPhone.trim() ||
      !newOrder.senderEmail.trim() ||
      !newOrder.pickupAddress.trim() ||
      !newOrder.receiverName.trim() ||
      !newOrder.receiverPhone.trim() ||
      !newOrder.receiverEmail.trim() ||
      !newOrder.dropAddress.trim() ||
      !newOrder.lengthCm ||
      !newOrder.widthCm ||
      !newOrder.heightCm ||
      !newOrder.actualWeight
    ) {
      setErrorMessage("Please fill all required customer, sender, receiver, and parcel fields.");
      return;
    }

    try {
      const res = await api.createOrder({
        customerId: Number(newOrder.customerId),
        senderName: newOrder.senderName.trim(),
        senderPhone: newOrder.senderPhone.trim(),
        senderEmail: newOrder.senderEmail.trim(),
        senderAddress: newOrder.pickupAddress.trim(),
        receiverName: newOrder.receiverName.trim(),
        receiverPhone: newOrder.receiverPhone.trim(),
        receiverEmail: newOrder.receiverEmail.trim(),
        receiverAddress: newOrder.dropAddress.trim(),
        pickupAddress: newOrder.pickupAddress.trim(),
        dropAddress: newOrder.dropAddress.trim(),
        pickupLat: pickupCoords?.lat,
        pickupLng: pickupCoords?.lng,
        dropLat: dropCoords?.lat,
        dropLng: dropCoords?.lng,
        lengthCm: Number(newOrder.lengthCm),
        widthCm: Number(newOrder.widthCm),
        heightCm: Number(newOrder.heightCm),
        actualWeight: Number(newOrder.actualWeight),
        orderType: newOrder.orderType,
        objectType: newOrder.objectType,
        paymentType: newOrder.paymentType,
        ...(newOrder.customDeliveryCharge !== ""
          ? { customDeliveryCharge: Number(newOrder.customDeliveryCharge) }
          : {}),
        ...(newOrder.customCodCharge !== ""
          ? { customCodCharge: Number(newOrder.customCodCharge) }
          : {}),
      });

      if (res.success) {
        setCreateFormOpen(false);
        setAdminQuote(null);
        setPickupCoords(null);
        setDropCoords(null);
        setPickupSuggestions([]);
        setDropSuggestions([]);
        setParcelImageUri(null);
        setVisionResult(null);
        setNewOrder({
          customerId: "",
          senderName: "",
          senderPhone: "",
          senderEmail: "",
          pickupAddress: "",
          receiverName: "",
          receiverPhone: "",
          receiverEmail: "",
          dropAddress: "",
          lengthCm: "",
          widthCm: "",
          heightCm: "",
          actualWeight: "",
          orderType: "B2C",
          objectType: "Other",
          paymentType: "PREPAID",
          customDeliveryCharge: "",
          customCodCharge: "",
        });
        loadOrders();
      }
    } catch (err) {
      setErrorMessage(err.message || "Failed to create order.");
    }
  };

  const handleAdminAddressChange = async (value, type) => {
    if (type === "pickup") {
      setNewOrder((prev) => ({ ...prev, pickupAddress: value }));
      setPickupCoords(null);
      const list = await fetchMapAddressSuggestions(value, geoapifyKey);
      setPickupSuggestions(list);
    } else {
      setNewOrder((prev) => ({ ...prev, dropAddress: value }));
      setDropCoords(null);
      const list = await fetchMapAddressSuggestions(value, geoapifyKey);
      setDropSuggestions(list);
    }
  };

  const handleSelectAdminSuggestion = (s, type) => {
    if (type === "pickup") {
      setNewOrder((prev) => ({ ...prev, pickupAddress: s.formatted }));
      setPickupCoords({ lat: s.lat, lng: s.lon });
      setPickupSuggestions([]);
    } else {
      setNewOrder((prev) => ({ ...prev, dropAddress: s.formatted }));
      setDropCoords({ lat: s.lat, lng: s.lon });
      setDropSuggestions([]);
    }
  };

  const handleAdminCameraDetected = (data) => {
    setCameraScannerOpen(false);
    setParcelImageUri(data.snapshotUri || null);
    setVisionResult(data);
    setNewOrder((prev) => ({
      ...prev,
      lengthCm: String(data.lengthCm),
      widthCm: String(data.widthCm),
      heightCm: String(data.heightCm),
      actualWeight: prev.actualWeight || String(data.estimatedWeightKg),
      objectType: data.objectType || prev.objectType,
    }));
  };

  const handleCalculateAdminQuote = async () => {
    setErrorMessage("");
    if (
      !newOrder.pickupAddress.trim() ||
      !newOrder.dropAddress.trim() ||
      !newOrder.lengthCm ||
      !newOrder.widthCm ||
      !newOrder.heightCm ||
      !newOrder.actualWeight
    ) {
      setErrorMessage("Enter pickup/drop addresses, dimensions, and weight first to compute automated quote.");
      return;
    }
    try {
      setEstimatingQuote(true);
      const res = await api.estimateOrderCharges({
        pickupAddress: newOrder.pickupAddress,
        dropAddress: newOrder.dropAddress,
        pickupLat: pickupCoords?.lat,
        pickupLng: pickupCoords?.lng,
        dropLat: dropCoords?.lat,
        dropLng: dropCoords?.lng,
        lengthCm: Number(newOrder.lengthCm),
        widthCm: Number(newOrder.widthCm),
        heightCm: Number(newOrder.heightCm),
        actualWeight: Number(newOrder.actualWeight),
        orderType: newOrder.orderType,
        objectType: newOrder.objectType,
        paymentType: newOrder.paymentType,
      });
      if (res.success && res.data) {
        setAdminQuote(res.data);
        setNewOrder((prev) => ({
          ...prev,
          customDeliveryCharge: String(res.data.deliveryCharge),
          customCodCharge: String(res.data.codCharge),
        }));
      }
    } catch (err) {
      setErrorMessage(err.message || "Failed to evaluate automated quote.");
    } finally {
      setEstimatingQuote(false);
    }
  };

  const openPriceEditModal = (order) => {
    setSelectedOrder(order);
    setPriceForm({
      deliveryCharge: String(Number(order.deliveryCharge || 0).toFixed(2)),
      codCharge: String(Number(order.codCharge || 0).toFixed(2)),
      remarks: "",
    });
    setPriceEditOpen(true);
  };

  const handleUpdateOrderPrice = async () => {
    if (!selectedOrder) return;
    try {
      const res = await api.updateOrderPrice(selectedOrder.id, {
        deliveryCharge: Number(priceForm.deliveryCharge),
        codCharge: Number(priceForm.codCharge || 0),
        remarks: priceForm.remarks,
      });
      if (res.success) {
        setPriceEditOpen(false);
        loadOrders();
        if (detailsOpen) viewDetails(selectedOrder.id);
      }
    } catch (err) {
      Alert.alert("Error", err.message || "Failed to update order price.");
    }
  };

  const handleOverrideStatus = async () => {
    if (!selectedOrder) return;
    if (!statusRemarks.trim()) {
      Alert.alert("Validation", "Please enter audit trail remarks.");
      return;
    }
    try {
      const res = await api.updateOrderStatus(
        selectedOrder.id,
        overrideStatus,
        statusRemarks.trim()
      );
      if (res.success) {
        setStatusOverrideOpen(false);
        setStatusRemarks("");
        loadOrders();
        if (detailsOpen) viewDetails(selectedOrder.id);
      }
    } catch (err) {
      Alert.alert("Error", err.message || "Error updating status.");
    }
  };

  const viewDetails = async (id) => {
    try {
      const res = await api.getOrderById(id);
      if (res.success) {
        setSelectedOrder(res.data);
        setDetailsOpen(true);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const viewTracking = async (id) => {
    try {
      const res = await api.getOrderById(id);
      if (res.success) {
        setSelectedOrder(res.data);
        setTrackingOpen(true);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const pickerConfig = (() => {
    switch (activePicker) {
      case "statusFilter":
        return {
          title: "Filter by Status",
          options: STATUS_OPTIONS,
          selectedValue: statusFilter,
          onSelect: (v) => {
            setStatusFilter(v);
            setPage(1);
          },
        };
      case "typeFilter":
        return {
          title: "Filter by Segment",
          options: [
            { value: "", label: "All Segments" },
            { value: "B2B", label: "B2B Business" },
            { value: "B2C", label: "B2C Retail" },
          ],
          selectedValue: typeFilter,
          onSelect: (v) => {
            setTypeFilter(v);
            setPage(1);
          },
        };
      case "paymentFilter":
        return {
          title: "Filter by Payment",
          options: [
            { value: "", label: "All Payments" },
            { value: "PREPAID", label: "Prepaid" },
            { value: "COD", label: "COD Surcharge" },
          ],
          selectedValue: paymentFilter,
          onSelect: (v) => {
            setPaymentFilter(v);
            setPage(1);
          },
        };
      case "customerFilter":
        return {
          title: "Filter by Customer",
          options: [
            { value: "", label: "All Customers" },
            ...customers.map((c) => ({
              value: String(c.id),
              label: `${c.firstName} ${c.lastName}`,
            })),
          ],
          selectedValue: customerFilter,
          onSelect: (v) => {
            setCustomerFilter(v);
            setPage(1);
          },
        };
      case "overrideStatus":
        return {
          title: "Select Logistics Stage",
          options: OVERRIDE_STATUS_OPTIONS,
          selectedValue: overrideStatus,
          onSelect: (v) => setOverrideStatus(v),
        };
      case "newCustomer":
        return {
          title: "Select Client / Customer",
          options: customers.map((c) => ({
            value: String(c.id),
            label: `${c.firstName} ${c.lastName} (${c.email})`,
          })),
          selectedValue: newOrder.customerId,
          onSelect: (v) => {
            const matched = customers.find((c) => String(c.id) === String(v));
            setNewOrder((prev) => ({
              ...prev,
              customerId: v,
              senderName: matched ? `${matched.firstName} ${matched.lastName}`.trim() : prev.senderName,
              senderPhone: matched?.phone || prev.senderPhone,
              senderEmail: matched?.email || prev.senderEmail,
            }));
          },
        };
      case "newOrderType":
        return {
          title: "Client Segment",
          options: [
            { value: "B2C", label: "B2C Retail" },
            { value: "B2B", label: "B2B Business" },
          ],
          selectedValue: newOrder.orderType,
          onSelect: (v) => setNewOrder({ ...newOrder, orderType: v }),
        };
      case "newObjectType":
        return {
          title: "Object Type (Category Base Price)",
          options: OBJECT_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
          selectedValue: newOrder.objectType,
          onSelect: (v) => setNewOrder({ ...newOrder, objectType: v }),
        };
      case "newPaymentType":
        return {
          title: "Payment Category",
          options: [
            { value: "PREPAID", label: "Prepaid" },
            { value: "COD", label: "Cash on Delivery (COD)" },
          ],
          selectedValue: newOrder.paymentType,
          onSelect: (v) => setNewOrder({ ...newOrder, paymentType: v }),
        };
      default:
        return null;
    }
  })();

  const trackStepIdx = selectedOrder
    ? selectedOrder.status === "FAILED" || selectedOrder.status === "CANCELLED"
      ? -1
      : TRACK_STEPS.findIndex((s) => s.key === selectedOrder.status)
    : -1;

  return (
    <View style={{ gap: 16 }}>
      {/* Header */}
      <View style={styles.titleSection}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>
            {failedOnly ? "Failed Deliveries Logger" : "Fulfillment Shipments"}
          </Text>
          <Text style={[styles.pageSub, { color: theme.textMuted }]}>
            {failedOnly
              ? "Oversee and initiate retries on failed packages"
              : "Review transit status, override status logs, and configure drivers"}
          </Text>
        </View>
        {!failedOnly && (
          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
            onPress={() => setCreateFormOpen(true)}
          >
            <Plus size={15} color={theme.textActiveItem} />
            <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 12 }}>
              Create Order
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Filters Card */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 10 },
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
            placeholder="Search order code..."
            placeholderTextColor={theme.textMuted}
            value={searchQuery}
            onChangeText={(v) => {
              setSearchQuery(v);
              setPage(1);
            }}
          />
        </View>

        <View style={styles.filterGrid}>
          {!failedOnly && (
            <View style={{ width: "48%", flexGrow: 1 }}>
              <SelectField
                valueLabel={STATUS_OPTIONS.find((s) => s.value === statusFilter)?.label}
                onPress={() => setActivePicker("statusFilter")}
                theme={theme}
              />
            </View>
          )}
          <View style={{ width: "48%", flexGrow: 1 }}>
            <SelectField
              valueLabel={
                typeFilter === "B2B"
                  ? "B2B Business"
                  : typeFilter === "B2C"
                  ? "B2C Retail"
                  : "All Segments"
              }
              onPress={() => setActivePicker("typeFilter")}
              theme={theme}
            />
          </View>
          <View style={{ width: "48%", flexGrow: 1 }}>
            <SelectField
              valueLabel={
                paymentFilter === "PREPAID"
                  ? "Prepaid"
                  : paymentFilter === "COD"
                  ? "COD Surcharge"
                  : "All Payments"
              }
              onPress={() => setActivePicker("paymentFilter")}
              theme={theme}
            />
          </View>
          <View style={{ width: "48%", flexGrow: 1 }}>
            <SelectField
              valueLabel={
                customers.find((c) => String(c.id) === String(customerFilter))
                  ? `${customers.find((c) => String(c.id) === String(customerFilter)).firstName} ${
                      customers.find((c) => String(c.id) === String(customerFilter)).lastName
                    }`
                  : "All Customers"
              }
              onPress={() => setActivePicker("customerFilter")}
              theme={theme}
            />
          </View>
        </View>

        <Text style={{ fontSize: 12, fontWeight: "700", color: theme.textMuted }}>
          Total Found: {total} Shipments
        </Text>
      </View>

      {/* Orders List */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 12 },
        ]}
      >
        {loading ? (
          <View style={{ paddingVertical: 36, alignItems: "center" }}>
            <ActivityIndicator size="large" color={theme.primary} />
          </View>
        ) : orders.length === 0 ? (
          <Text style={{ paddingVertical: 32, textAlign: "center", color: theme.textMuted, fontSize: 13 }}>
            No shipments matching these filters were found in the database.
          </Text>
        ) : (
          orders.map((order) => (
            <View
              key={order.id}
              style={[
                styles.orderCard,
                { backgroundColor: theme.bgApp, borderColor: theme.border },
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={{ fontWeight: "800", fontSize: 13, color: theme.primary }}>
                  {order.orderNumber}
                </Text>
                <StatusBadge status={order.status} theme={theme} />
              </View>

              <Text style={{ fontSize: 12, fontWeight: "600", color: theme.textPrimary }}>
                {order.senderName || (order.customer ? `${order.customer.firstName} ${order.customer.lastName}` : "System User")}
                {order.receiverName ? ` ➔ ${order.receiverName}` : ""}
              </Text>

              <Text style={{ fontSize: 11, color: theme.textSecondary }} numberOfLines={2}>
                {order.pickupAddressLine} ➔ {order.dropAddressLine} • {order.orderType} •{" "}
                <Text
                  style={{
                    fontWeight: "700",
                    color:
                      order.paymentType === "COD"
                        ? theme.status.PENDING.dot
                        : theme.primary,
                  }}
                >
                  {order.paymentType}
                </Text>
              </Text>

              <View style={styles.rowBetween}>
                <Text style={{ fontSize: 11, color: theme.textMuted }}>
                  {Number(order.billableWeight).toFixed(2)} KG •{" "}
                  {new Date(order.createdAt).toLocaleDateString()}
                </Text>
                <Text style={{ fontSize: 13, fontWeight: "800", color: theme.textPrimary }}>
                  ₹{Number(order.totalAmount).toFixed(2)}
                </Text>
              </View>

              <View style={[styles.rowBetween, { borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 10 }]}>
                {order.assignedAgent ? (
                  <Text style={{ fontSize: 11, fontWeight: "600", color: theme.textSecondary }}>
                    Driver: {order.assignedAgent.firstName} {order.assignedAgent.lastName}
                  </Text>
                ) : (
                  <TouchableOpacity
                    style={[
                      styles.smallBtn,
                      { backgroundColor: theme.bgCard, borderColor: theme.border },
                    ]}
                    onPress={() => {
                      setSelectedOrder(order);
                      setAssignAgentOpen(true);
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: "600", color: theme.textSecondary }}>
                      Assign Agent
                    </Text>
                  </TouchableOpacity>
                )}

                <View style={{ flexDirection: "row", gap: 6 }}>
                  <TouchableOpacity
                    style={[styles.iconBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
                    onPress={() => viewDetails(order.id)}
                  >
                    <Eye size={15} color={theme.textSecondary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.iconBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
                    onPress={() => viewTracking(order.id)}
                  >
                    <Compass size={15} color={theme.textSecondary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={order.status === "DELIVERED"}
                    style={[
                      styles.iconBtn,
                      {
                        backgroundColor: theme.bgCard,
                        borderColor: theme.border,
                        opacity: order.status === "DELIVERED" ? 0.4 : 1,
                      },
                    ]}
                    onPress={() => {
                      if (order.status === "DELIVERED") return;
                      setSelectedOrder(order);
                      setAssignAgentOpen(true);
                    }}
                  >
                    <UserCheck size={15} color={theme.textSecondary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.iconBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
                    onPress={() => {
                      setSelectedOrder(order);
                      setOverrideStatus(order.status);
                      setStatusRemarks("");
                      setStatusOverrideOpen(true);
                    }}
                  >
                    <CheckSquare size={15} color={theme.textSecondary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.iconBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
                    onPress={() => openPriceEditModal(order)}
                  >
                    <DollarSign size={15} color={theme.primary} />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ))
        )}

        {/* Pagination */}
        <View style={[styles.rowBetween, { borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 12 }]}>
          <Text style={{ fontSize: 12, color: theme.textMuted }}>
            Page {page} of {totalPages || 1}
          </Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TouchableOpacity
              disabled={page <= 1}
              onPress={() => setPage(page - 1)}
              style={[
                styles.smallBtn,
                {
                  backgroundColor: theme.bgApp,
                  borderColor: theme.border,
                  opacity: page <= 1 ? 0.5 : 1,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                },
              ]}
            >
              <ChevronLeft size={14} color={theme.textSecondary} />
              <Text style={{ fontSize: 12, fontWeight: "600", color: theme.textSecondary }}>
                Prev
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={page >= totalPages}
              onPress={() => setPage(page + 1)}
              style={[
                styles.smallBtn,
                {
                  backgroundColor: theme.bgApp,
                  borderColor: theme.border,
                  opacity: page >= totalPages ? 0.5 : 1,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                },
              ]}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: theme.textSecondary }}>
                Next
              </Text>
              <ChevronRight size={14} color={theme.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Order Details Modal */}
      <Modal
        visible={detailsOpen && !!selectedOrder}
        transparent
        animationType="fade"
        onRequestClose={() => setDetailsOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                  Shipment: {selectedOrder?.orderNumber}
                </Text>
                {selectedOrder && <StatusBadge status={selectedOrder.status} theme={theme} />}
              </View>
              <TouchableOpacity onPress={() => setDetailsOpen(false)}>
                <Text style={{ fontSize: 16, color: theme.textMuted }}>✕</Text>
              </TouchableOpacity>
            </View>

            {selectedOrder && (
              <ScrollView style={{ maxHeight: 480 }} contentContainerStyle={{ padding: 16, gap: 14 }}>
                <View style={[styles.subBox, { backgroundColor: theme.bgApp, borderColor: theme.border, gap: 4 }]}>
                  <View style={styles.subBoxHeader}>
                    <Users size={15} color={theme.primary} />
                    <Text style={[styles.subBoxTitle, { color: theme.textPrimary }]}>
                      Sender, Receiver & Booking Customer
                    </Text>
                  </View>
                  <Text style={{ fontSize: 12, fontWeight: "700", color: theme.textPrimary }}>
                    Sender: {selectedOrder.senderName || `${selectedOrder.customer?.firstName || ""} ${selectedOrder.customer?.lastName || ""}`.trim()}
                  </Text>
                  <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                    {selectedOrder.senderPhone || selectedOrder.customer?.phone || "N/A"} • {selectedOrder.senderEmail || selectedOrder.customer?.email || "N/A"}
                  </Text>
                  <Text style={{ fontSize: 12, fontWeight: "700", color: theme.textPrimary, marginTop: 4 }}>
                    Receiver: {selectedOrder.receiverName || "Recipient"}
                  </Text>
                  <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                    {selectedOrder.receiverPhone || "N/A"} • {selectedOrder.receiverEmail || "N/A"}
                  </Text>
                  <Text style={{ fontSize: 10, color: theme.textMuted, marginTop: 4 }}>
                    Booked By: {selectedOrder.customer?.firstName} {selectedOrder.customer?.lastName} ({selectedOrder.customer?.email})
                  </Text>
                  {selectedOrder.status === "DELIVERED" && !!selectedOrder.deliveredToName && (
                    <Text style={{ fontSize: 11, color: theme.status.DELIVERED.dot, fontWeight: "700", marginTop: 4 }}>
                      Delivery Confirmed: Handed to {selectedOrder.deliveredToName}
                    </Text>
                  )}
                </View>

                <View style={[styles.subBox, { backgroundColor: theme.bgApp, borderColor: theme.border }]}>
                  <View style={styles.subBoxHeader}>
                    <Truck size={15} color={theme.primary} />
                    <Text style={[styles.subBoxTitle, { color: theme.textPrimary }]}>
                      Assigned Logistics Agent
                    </Text>
                  </View>
                  {selectedOrder.assignedAgent ? (
                    <>
                      <Text style={{ fontSize: 13, fontWeight: "700", color: theme.textPrimary }}>
                        {selectedOrder.assignedAgent.firstName} {selectedOrder.assignedAgent.lastName}
                      </Text>
                      <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                        Phone: {selectedOrder.assignedAgent.phone} • ID: #{selectedOrder.assignedAgent.id}
                      </Text>
                    </>
                  ) : (
                    <View style={{ alignItems: "center", gap: 8, paddingVertical: 6 }}>
                      <Text style={{ fontSize: 12, color: theme.status.FAILED.text, fontWeight: "600" }}>
                        No driver assigned
                      </Text>
                      <TouchableOpacity
                        style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                        onPress={() => {
                          setAssignAgentOpen(true);
                        }}
                      >
                        <Text style={{ color: theme.textActiveItem, fontSize: 11, fontWeight: "700" }}>
                          Assign Driver Now
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>

                <View style={[styles.subBox, { borderColor: theme.border }]}>
                  <View style={styles.subBoxHeader}>
                    <MapPin size={15} color={theme.primary} />
                    <Text style={[styles.subBoxTitle, { color: theme.textPrimary }]}>Routing Terminals</Text>
                  </View>
                  <Text style={{ fontSize: 12, color: theme.textPrimary }}>
                    <Text style={{ fontWeight: "700", color: theme.status.OUT_FOR_DELIVERY.text }}>
                      PICKUP:{" "}
                    </Text>
                    {selectedOrder.pickupAddressLine} (Pincode: {selectedOrder.pickupPincode})
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textPrimary, marginTop: 6 }}>
                    <Text style={{ fontWeight: "700", color: theme.status.FAILED.text }}>DROP: </Text>
                    {selectedOrder.dropAddressLine} (Pincode: {selectedOrder.dropPincode})
                  </Text>
                </View>

                <View style={[styles.subBox, { borderColor: theme.border, gap: 6 }]}>
                  <View style={[styles.subBoxHeader, { justifyContent: "space-between" }]}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Scale size={15} color={theme.primary} />
                      <Text style={[styles.subBoxTitle, { color: theme.textPrimary }]}>
                        Physical Dimensions & Invoice
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.smallBtn, { backgroundColor: theme.bgApp, borderColor: theme.border, flexDirection: "row", alignItems: "center", gap: 4 }]}
                      onPress={() => openPriceEditModal(selectedOrder)}
                    >
                      <Edit2 size={11} color={theme.primary} />
                      <Text style={{ fontSize: 11, fontWeight: "700", color: theme.primary }}>Edit Price</Text>
                    </TouchableOpacity>
                  </View>
                  <KvRow
                    label="Package Size"
                    value={`${Number(selectedOrder.lengthCm)} × ${Number(
                      selectedOrder.widthCm
                    )} × ${Number(selectedOrder.heightCm)} cm`}
                    theme={theme}
                  />
                  <KvRow
                    label="Actual / Billable Wt"
                    value={`${Number(selectedOrder.actualWeight).toFixed(2)} / ${Number(
                      selectedOrder.billableWeight
                    ).toFixed(2)} KG`}
                    theme={theme}
                  />
                  <KvRow
                    label="Delivery Fee"
                    value={`₹${Number(selectedOrder.deliveryCharge).toFixed(2)}`}
                    theme={theme}
                  />
                  <KvRow
                    label="COD Surcharge"
                    value={`₹${Number(selectedOrder.codCharge).toFixed(2)}`}
                    theme={theme}
                  />
                  <KvRow
                    label="Total Amount"
                    value={`₹${Number(selectedOrder.totalAmount).toFixed(2)}`}
                    bold
                    theme={theme}
                  />
                  <View style={[styles.methodBadge, { backgroundColor: theme.primaryLight }]}>
                    <Text style={{ fontSize: 11, fontWeight: "700", color: theme.primary }}>
                      Method: {selectedOrder.paymentType} • Segment: {selectedOrder.orderType}
                    </Text>
                  </View>
                </View>

                <AiEtaCard
                  theme={theme}
                  orderId={selectedOrder.id}
                  status={selectedOrder.status}
                  title="AI Multi-Factor Delivery ETA"
                />

                <DeliveryChatPanel
                  theme={theme}
                  orderId={selectedOrder.id}
                  orderStatus={selectedOrder.status}
                  title="Delivery Chat History (Admin Reference)"
                />

                <View style={{ gap: 8 }}>
                  <Text style={{ fontSize: 13, fontWeight: "800", color: theme.textPrimary }}>
                    Immutable Tracking History
                  </Text>
                  {selectedOrder.trackingHistory && selectedOrder.trackingHistory.length > 0 ? (
                    selectedOrder.trackingHistory.map((item) => (
                      <View
                        key={item.id}
                        style={[
                          styles.subBox,
                          { backgroundColor: theme.bgApp, borderColor: theme.border },
                        ]}
                      >
                        <View style={styles.rowBetween}>
                          <Text style={{ fontWeight: "700", fontSize: 12, color: theme.textPrimary }}>
                            {item.status}
                          </Text>
                          <Text style={{ fontSize: 10, color: theme.textMuted }}>
                            {new Date(item.createdAt).toLocaleString()}
                          </Text>
                        </View>
                        {!!item.remarks && (
                          <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 3 }}>
                            {item.remarks}
                          </Text>
                        )}
                        <Text style={{ fontSize: 10, color: theme.textMuted, marginTop: 4, fontWeight: "600" }}>
                          Updated By: {item.updatedBy?.firstName} {item.updatedBy?.lastName} (
                          {item.updatedBy?.role})
                        </Text>
                      </View>
                    ))
                  ) : (
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      No tracking updates found.
                    </Text>
                  )}
                </View>

                <View style={{ gap: 8 }}>
                  <Text style={{ fontSize: 13, fontWeight: "800", color: theme.textPrimary }}>
                    Agent Assignment History
                  </Text>
                  {selectedOrder.assignmentHistory && selectedOrder.assignmentHistory.length > 0 ? (
                    selectedOrder.assignmentHistory.map((entry) => (
                      <View
                        key={entry.id}
                        style={[
                          styles.subBox,
                          { backgroundColor: theme.bgApp, borderColor: theme.border },
                        ]}
                      >
                        <View style={styles.rowBetween}>
                          <Text style={{ fontWeight: "700", fontSize: 12, color: theme.textPrimary }}>
                            {entry.agent
                              ? `${entry.agent.firstName} ${entry.agent.lastName}`
                              : `Agent #${entry.agentId}`}{" "}
                            ({entry.assignmentMode}
                            {entry.score != null ? ` • ${Number(entry.score).toFixed(1)}/100` : ""})
                          </Text>
                          <Text style={{ fontSize: 10, color: theme.textMuted }}>
                            {new Date(entry.createdAt).toLocaleString()}
                          </Text>
                        </View>
                        {!!entry.overrideReason && (
                          <Text style={{ fontSize: 11, color: "#b45309", marginTop: 3, fontWeight: "600" }}>
                            Override: {entry.overrideReason}
                          </Text>
                        )}
                        {Array.isArray(entry.selectionReasons) && entry.selectionReasons.length > 0 && (
                          <Text style={{ fontSize: 11, color: theme.textSecondary, marginTop: 3 }}>
                            {entry.selectionReasons.join(" • ")}
                          </Text>
                        )}
                      </View>
                    ))
                  ) : (
                    <Text style={{ fontSize: 12, color: theme.textMuted }}>
                      No assignment history recorded yet.
                    </Text>
                  )}
                </View>
              </ScrollView>
            )}

            <View style={[styles.modalFooter, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                style={[styles.secondaryBtn, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
                onPress={() => setDetailsOpen(false)}
              >
                <Text style={{ color: theme.textSecondary, fontWeight: "600", fontSize: 12 }}>
                  Close Panel
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Track Order Modal */}
      <Modal
        visible={trackingOpen && !!selectedOrder}
        transparent
        animationType="fade"
        onRequestClose={() => setTrackingOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                  Track Shipment: {selectedOrder?.orderNumber}
                </Text>
                {selectedOrder && <StatusBadge status={selectedOrder.status} theme={theme} />}
              </View>
              <TouchableOpacity onPress={() => setTrackingOpen(false)}>
                <Text style={{ fontSize: 16, color: theme.textMuted }}>✕</Text>
              </TouchableOpacity>
            </View>

            {selectedOrder && (
              <ScrollView style={{ maxHeight: 480 }} contentContainerStyle={{ padding: 16, gap: 14 }}>
                <View style={[styles.subBox, { backgroundColor: theme.bgApp, borderColor: theme.border }]}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={styles.timelineWrapper}>
                      <View style={[styles.trackLineBg, { backgroundColor: theme.border }]} />
                      {trackStepIdx >= 0 && (
                        <View
                          style={[
                            styles.trackLineFill,
                            {
                              width: `${(trackStepIdx / (TRACK_STEPS.length - 1)) * 84}%`,
                              backgroundColor:
                                selectedOrder.status === "FAILED" ? "#ef4444" : theme.primary,
                            },
                          ]}
                        />
                      )}
                      {TRACK_STEPS.map((s, idx) => {
                        const isPast = trackStepIdx >= idx;
                        const isCurrent = trackStepIdx === idx;
                        const isFailed = selectedOrder.status === "FAILED" && idx === 5;
                        const stepColor = isCurrent
                          ? isFailed
                            ? "#ef4444"
                            : theme.primary
                          : isPast
                          ? isFailed
                            ? "#ef4444"
                            : "#10b981"
                          : theme.border;
                        return (
                          <View key={idx} style={styles.stepCol}>
                            <View
                              style={[
                                styles.stepNode,
                                {
                                  backgroundColor: isCurrent
                                    ? theme.bgCard
                                    : isPast
                                    ? stepColor
                                    : theme.bgApp,
                                  borderColor: isCurrent
                                    ? stepColor
                                    : isPast
                                    ? "transparent"
                                    : theme.border,
                                  borderWidth: isCurrent ? 3 : isPast ? 0 : 3,
                                },
                              ]}
                            >
                              {isPast && !isCurrent ? (
                                <CheckCircle2 size={14} color="#ffffff" />
                              ) : (
                                <View
                                  style={{
                                    width: 8,
                                    height: 8,
                                    borderRadius: 4,
                                    backgroundColor: stepColor,
                                  }}
                                />
                              )}
                            </View>
                            <Text
                              style={{
                                marginTop: 8,
                                fontSize: 10,
                                textAlign: "center",
                                fontWeight: isCurrent ? "800" : isPast ? "700" : "500",
                                color: isCurrent
                                  ? theme.textPrimary
                                  : isPast
                                  ? theme.textSecondary
                                  : theme.textMuted,
                              }}
                            >
                              {isFailed ? "Failed" : s.label}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  </ScrollView>
                </View>

                <View style={[styles.subBox, { borderColor: theme.border, gap: 6 }]}>
                  <Text style={[styles.microTitle, { color: theme.textMuted }]}>
                    ROUTING & SPECIFICATIONS
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textPrimary }}>
                    <Text style={{ fontWeight: "700" }}>Pickup: </Text>
                    {selectedOrder.pickupAddressLine}
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textPrimary }}>
                    <Text style={{ fontWeight: "700" }}>Delivery: </Text>
                    {selectedOrder.dropAddressLine}
                  </Text>
                  <KvRow
                    label="Billable Weight"
                    value={`${Number(selectedOrder.billableWeight).toFixed(2)} KG`}
                    theme={theme}
                  />
                  <KvRow
                    label="Fulfillment Charge"
                    value={`₹${Number(selectedOrder.totalAmount).toFixed(2)}`}
                    bold
                    theme={theme}
                  />
                </View>

                <View style={[styles.subBox, { borderColor: theme.border, gap: 8 }]}>
                  <Text style={[styles.microTitle, { color: theme.textMuted }]}>
                    DELIVERY PARTNER
                  </Text>
                  {selectedOrder.assignedAgent ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                      <View
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 16,
                          backgroundColor: theme.primaryLight,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <User size={16} color={theme.primary} />
                      </View>
                      <View>
                        <Text style={{ fontSize: 13, fontWeight: "700", color: theme.textPrimary }}>
                          {selectedOrder.assignedAgent.firstName}{" "}
                          {selectedOrder.assignedAgent.lastName}
                        </Text>
                        <Text style={{ fontSize: 11, color: theme.textMuted }}>
                          Phone: {selectedOrder.assignedAgent.phone}
                        </Text>
                      </View>
                    </View>
                  ) : (
                    <Text style={{ fontSize: 12, color: theme.textMuted, fontStyle: "italic" }}>
                      No delivery partner assigned yet.
                    </Text>
                  )}
                </View>
              </ScrollView>
            )}

            <View style={[styles.modalFooter, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                style={[styles.secondaryBtn, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
                onPress={() => setTrackingOpen(false)}
              >
                <Text style={{ color: theme.textSecondary, fontWeight: "600", fontSize: 12 }}>
                  Close Tracker
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Intelligent Assign Agent Modal */}
      <AssignAgentModal
        visible={assignAgentOpen && !!selectedOrder}
        order={selectedOrder}
        onClose={() => setAssignAgentOpen(false)}
        onAssigned={(updatedOrder) => {
          loadOrders();
          if (detailsOpen && updatedOrder?.id) {
            viewDetails(updatedOrder.id);
          }
        }}
        theme={theme}
      />

      {/* Status Override Modal */}
      <Modal
        visible={statusOverrideOpen && !!selectedOrder}
        transparent
        animationType="fade"
        onRequestClose={() => setStatusOverrideOpen(false)}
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
                Override Status - {selectedOrder?.orderNumber}
              </Text>
              <TouchableOpacity onPress={() => setStatusOverrideOpen(false)}>
                <Text style={{ fontSize: 16, color: theme.textMuted }}>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={{ padding: 16, gap: 12 }}>
              <SelectField
                label="Select Logistics Stage"
                valueLabel={
                  OVERRIDE_STATUS_OPTIONS.find((s) => s.value === overrideStatus)?.label
                }
                onPress={() => setActivePicker("overrideStatus")}
                theme={theme}
              />

              <View>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  Audit Trail Remarks / Reasons *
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
                  placeholder="Enter manual change description..."
                  placeholderTextColor={theme.textMuted}
                  value={statusRemarks}
                  onChangeText={setStatusRemarks}
                />
              </View>
            </View>

            <View style={[styles.modalFooter, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                style={[styles.secondaryBtn, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
                onPress={() => setStatusOverrideOpen(false)}
              >
                <Text style={{ color: theme.textSecondary, fontWeight: "600", fontSize: 12 }}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                onPress={handleOverrideStatus}
              >
                <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 12 }}>
                  Override Status
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Create Order Modal */}
      <Modal
        visible={createFormOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCreateFormOpen(false)}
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
                Book New Shipment Cargo
              </Text>
              <TouchableOpacity onPress={() => setCreateFormOpen(false)}>
                <Text style={{ fontSize: 16, color: theme.textMuted }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 450 }} contentContainerStyle={{ padding: 16, gap: 12 }}>
              {!!errorMessage && (
                <View style={[styles.errBox, { backgroundColor: theme.status.FAILED.bg }]}>
                  <Text style={{ color: theme.status.FAILED.text, fontSize: 12, fontWeight: "600" }}>
                    {errorMessage}
                  </Text>
                </View>
              )}

              <SelectField
                label="Select Client / Customer *"
                placeholder="-- Choose Customer --"
                valueLabel={
                  customers.find((c) => String(c.id) === String(newOrder.customerId))
                    ? `${customers.find((c) => String(c.id) === String(newOrder.customerId)).firstName} ${
                        customers.find((c) => String(c.id) === String(newOrder.customerId)).lastName
                      }`
                    : ""
                }
                onPress={() => setActivePicker("newCustomer")}
                theme={theme}
              />

              {/* SENDER DETAILS */}
              <View style={[styles.subBox, { backgroundColor: theme.bgApp, borderColor: theme.border, gap: 8 }]}>
                <Text style={{ fontSize: 11, fontWeight: "800", color: theme.primary }}>
                  SENDER (PICKUP PARTY)
                </Text>
                <View style={styles.row2}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.label, { color: theme.textSecondary }]}>Sender Name *</Text>
                    <TextInput
                      style={[styles.input, { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary }]}
                      placeholder="Sender name"
                      placeholderTextColor={theme.textMuted}
                      value={newOrder.senderName}
                      onChangeText={(v) => setNewOrder({ ...newOrder, senderName: v })}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.label, { color: theme.textSecondary }]}>Sender Contact *</Text>
                    <TextInput
                      style={[styles.input, { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary }]}
                      placeholder="10-digit phone"
                      placeholderTextColor={theme.textMuted}
                      keyboardType="phone-pad"
                      value={newOrder.senderPhone}
                      onChangeText={(v) => setNewOrder({ ...newOrder, senderPhone: v })}
                    />
                  </View>
                </View>
                <View>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Sender Email *</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary }]}
                    placeholder="sender@gmail.com"
                    placeholderTextColor={theme.textMuted}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={newOrder.senderEmail}
                    onChangeText={(v) => setNewOrder({ ...newOrder, senderEmail: v })}
                  />
                </View>
                <View>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.label, { color: theme.textSecondary }]}>
                      Sender Complete Pickup Address *
                    </Text>
                    <Text style={{ fontSize: 10, fontWeight: "700", color: pickupCoords?.lat ? "#10b981" : theme.textMuted }}>
                      {pickupCoords?.lat ? "✓ Map Coordinates Set" : "Optional: pick map suggestion"}
                    </Text>
                  </View>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    placeholder="Type street/area and select map suggestion..."
                    placeholderTextColor={theme.textMuted}
                    value={newOrder.pickupAddress}
                    onChangeText={(v) => handleAdminAddressChange(v, "pickup")}
                  />
                  {pickupSuggestions.length > 0 && (
                    <View style={{ borderWidth: 1, borderColor: theme.border, borderRadius: 4, backgroundColor: theme.bgCard, marginTop: 4 }}>
                      {pickupSuggestions.map((s, idx) => (
                        <TouchableOpacity
                          key={idx}
                          style={{ padding: 8, borderBottomWidth: idx === pickupSuggestions.length - 1 ? 0 : 1, borderBottomColor: theme.border }}
                          onPress={() => handleSelectAdminSuggestion(s, "pickup")}
                        >
                          <Text style={{ fontSize: 11, color: theme.textPrimary }}>{s.formatted}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>
              </View>

              {/* RECEIVER DETAILS */}
              <View style={[styles.subBox, { backgroundColor: theme.bgApp, borderColor: theme.border, gap: 8 }]}>
                <Text style={{ fontSize: 11, fontWeight: "800", color: theme.primary }}>
                  RECEIVER (DELIVERY PARTY)
                </Text>
                <View style={styles.row2}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.label, { color: theme.textSecondary }]}>Receiver Name *</Text>
                    <TextInput
                      style={[styles.input, { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary }]}
                      placeholder="Receiver name"
                      placeholderTextColor={theme.textMuted}
                      value={newOrder.receiverName}
                      onChangeText={(v) => setNewOrder({ ...newOrder, receiverName: v })}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.label, { color: theme.textSecondary }]}>Receiver Contact *</Text>
                    <TextInput
                      style={[styles.input, { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary }]}
                      placeholder="10-digit phone"
                      placeholderTextColor={theme.textMuted}
                      keyboardType="phone-pad"
                      value={newOrder.receiverPhone}
                      onChangeText={(v) => setNewOrder({ ...newOrder, receiverPhone: v })}
                    />
                  </View>
                </View>
                <View>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Receiver Email *</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary }]}
                    placeholder="receiver@gmail.com"
                    placeholderTextColor={theme.textMuted}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={newOrder.receiverEmail}
                    onChangeText={(v) => setNewOrder({ ...newOrder, receiverEmail: v })}
                  />
                </View>
                <View>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.label, { color: theme.textSecondary }]}>
                      Receiver Complete Delivery Address *
                    </Text>
                    <Text style={{ fontSize: 10, fontWeight: "700", color: dropCoords?.lat ? "#10b981" : theme.textMuted }}>
                      {dropCoords?.lat ? "✓ Map Coordinates Set" : "Optional: pick map suggestion"}
                    </Text>
                  </View>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    placeholder="Type street/area and select map suggestion..."
                    placeholderTextColor={theme.textMuted}
                    value={newOrder.dropAddress}
                    onChangeText={(v) => handleAdminAddressChange(v, "drop")}
                  />
                  {dropSuggestions.length > 0 && (
                    <View style={{ borderWidth: 1, borderColor: theme.border, borderRadius: 4, backgroundColor: theme.bgCard, marginTop: 4 }}>
                      {dropSuggestions.map((s, idx) => (
                        <TouchableOpacity
                          key={idx}
                          style={{ padding: 8, borderBottomWidth: idx === dropSuggestions.length - 1 ? 0 : 1, borderBottomColor: theme.border }}
                          onPress={() => handleSelectAdminSuggestion(s, "drop")}
                        >
                          <Text style={{ fontSize: 11, color: theme.textPrimary }}>{s.formatted}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>
              </View>

              <View style={[styles.subBox, { backgroundColor: theme.bgApp, borderColor: theme.border, gap: 6 }]}>
                <View style={styles.rowBetween}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                    <Camera size={13} color={theme.primary} />
                    <Text style={{ fontSize: 11, fontWeight: "700", color: theme.textPrimary }}>
                      Live Camera Scanner (Optional)
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.smallBtn, { backgroundColor: theme.bgCard, borderColor: theme.border, flexDirection: "row", alignItems: "center", gap: 4 }]}
                    onPress={() => setCameraScannerOpen(true)}
                  >
                    <Camera size={11} color={theme.primary} />
                    <Text style={{ fontSize: 10, fontWeight: "700", color: theme.primary }}>
                      {visionResult ? "Re-Scan" : "Scan via Camera"}
                    </Text>
                  </TouchableOpacity>
                </View>
                {(parcelImageUri || visionResult) && (
                  <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                    {parcelImageUri && (
                      <Image source={{ uri: parcelImageUri }} style={{ width: 42, height: 42, borderRadius: 4 }} />
                    )}
                    {visionResult && (
                      <Text style={{ fontSize: 10, color: theme.primary, fontWeight: "700", flex: 1 }}>
                        {visionResult.packageType}: {visionResult.lengthCm}×{visionResult.widthCm}×{visionResult.heightCm} cm ({visionResult.confidence})
                      </Text>
                    )}
                  </View>
                )}
              </View>

              <LiveCameraDimensionModal
                visible={cameraScannerOpen}
                theme={theme}
                onClose={() => setCameraScannerOpen(false)}
                onDetected={handleAdminCameraDetected}
              />

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Length (cm) *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    keyboardType="numeric"
                    value={newOrder.lengthCm}
                    onChangeText={(v) => setNewOrder({ ...newOrder, lengthCm: v })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Width (cm) *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    keyboardType="numeric"
                    value={newOrder.widthCm}
                    onChangeText={(v) => setNewOrder({ ...newOrder, widthCm: v })}
                  />
                </View>
              </View>

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Height (cm) *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    keyboardType="numeric"
                    value={newOrder.heightCm}
                    onChangeText={(v) => setNewOrder({ ...newOrder, heightCm: v })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>
                    Actual Weight (KG) *
                  </Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    keyboardType="decimal-pad"
                    value={newOrder.actualWeight}
                    onChangeText={(v) => setNewOrder({ ...newOrder, actualWeight: v })}
                  />
                </View>
              </View>

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <SelectField
                    label="Client Segment *"
                    valueLabel={newOrder.orderType === "B2B" ? "B2B Business" : "B2C Retail"}
                    onPress={() => setActivePicker("newOrderType")}
                    theme={theme}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <SelectField
                    label="Payment Category *"
                    valueLabel={
                      newOrder.paymentType === "COD" ? "Cash on Delivery (COD)" : "Prepaid"
                    }
                    onPress={() => setActivePicker("newPaymentType")}
                    theme={theme}
                  />
                </View>
              </View>

              <SelectField
                label="Object Type (Category Base Price) *"
                valueLabel={
                  OBJECT_TYPE_OPTIONS.find((o) => o.value === newOrder.objectType)?.label ||
                  newOrder.objectType
                }
                onPress={() => setActivePicker("newObjectType")}
                theme={theme}
              />

              <View style={[styles.subBox, { backgroundColor: theme.bgApp, borderColor: theme.border, gap: 8 }]}>
                <View style={styles.rowBetween}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                    <Sparkles size={13} color={theme.primary} />
                    <Text style={{ fontSize: 12, fontWeight: "800", color: theme.textPrimary }}>
                      Automated Quote & Override
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.smallBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
                    onPress={handleCalculateAdminQuote}
                    disabled={estimatingQuote}
                  >
                    <Text style={{ fontSize: 11, fontWeight: "700", color: theme.primary }}>
                      {estimatingQuote ? "Evaluating..." : "Automated Quote"}
                    </Text>
                  </TouchableOpacity>
                </View>

                {adminQuote?.aiPricing && (
                  <View style={{ padding: 8, borderRadius: 4, backgroundColor: theme.bgCard, borderWidth: 1, borderColor: theme.border, gap: 3 }}>
                    <Text style={{ fontSize: 11, fontWeight: "700", color: theme.primary }}>
                      {adminQuote.objectType || newOrder.objectType} • {adminQuote.aiPricing.telemetry?.distanceKm} km ({adminQuote.aiPricing.telemetry?.trafficLevel}) • ₹{adminQuote.totalAmount}
                    </Text>
                    <Text style={{ fontSize: 10, color: theme.textSecondary }}>
                      Category ₹{adminQuote.categoryBasePrice ?? adminQuote.aiPricing.categoryBasePrice} + Predicted ₹{adminQuote.predictedCost ?? adminQuote.aiPricing.predictedCost} + Distance ₹{adminQuote.distanceCharge ?? adminQuote.aiPricing.distanceCharge}
                    </Text>
                    <Text style={{ fontSize: 10, color: theme.textMuted, fontStyle: "italic" }}>
                      {adminQuote.aiPricing.reasoningSummary}
                    </Text>
                  </View>
                )}

                {adminQuote?.etaPrediction && (
                  <AiEtaCard
                    theme={theme}
                    eta={adminQuote.etaPrediction}
                    compact
                    title="Estimated Delivery ETA"
                  />
                )}

                <View style={styles.row2}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.label, { color: theme.textSecondary }]}>Delivery Fee (₹)</Text>
                    <TextInput
                      style={[styles.input, { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary }]}
                      keyboardType="decimal-pad"
                      placeholder="Auto-Calculated"
                      placeholderTextColor={theme.textMuted}
                      value={newOrder.customDeliveryCharge}
                      onChangeText={(v) => setNewOrder({ ...newOrder, customDeliveryCharge: v })}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.label, { color: theme.textSecondary }]}>COD Fee (₹)</Text>
                    <TextInput
                      style={[styles.input, { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary }]}
                      keyboardType="decimal-pad"
                      placeholder="Auto Policy Fee"
                      placeholderTextColor={theme.textMuted}
                      value={newOrder.customCodCharge}
                      onChangeText={(v) => setNewOrder({ ...newOrder, customCodCharge: v })}
                    />
                  </View>
                </View>
              </View>
            </ScrollView>

            <View style={[styles.modalFooter, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                style={[styles.secondaryBtn, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
                onPress={() => setCreateFormOpen(false)}
              >
                <Text style={{ color: theme.textSecondary, fontWeight: "600", fontSize: 12 }}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                onPress={handleCreateOrder}
              >
                <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 12 }}>
                  Confirm Shipment Booking
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Edit Order Price Modal */}
      <Modal
        visible={priceEditOpen && !!selectedOrder}
        transparent
        animationType="fade"
        onRequestClose={() => setPriceEditOpen(false)}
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
                Edit Pricing • {selectedOrder?.orderNumber}
              </Text>
              <TouchableOpacity onPress={() => setPriceEditOpen(false)}>
                <Text style={{ fontSize: 16, color: theme.textMuted }}>✕</Text>
              </TouchableOpacity>
            </View>
            <View style={{ padding: 16, gap: 12 }}>
              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Delivery Fee (₹) *</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]}
                    keyboardType="decimal-pad"
                    value={priceForm.deliveryCharge}
                    onChangeText={(v) => setPriceForm({ ...priceForm, deliveryCharge: v })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>COD Fee (₹)</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]}
                    keyboardType="decimal-pad"
                    value={priceForm.codCharge}
                    onChangeText={(v) => setPriceForm({ ...priceForm, codCharge: v })}
                  />
                </View>
              </View>
              <View style={[styles.subBox, styles.rowBetween, { backgroundColor: theme.bgApp, borderColor: theme.border }]}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: theme.textMuted }}>Updated Total:</Text>
                <Text style={{ fontSize: 14, fontWeight: "900", color: theme.primary }}>
                  ₹{(Number(priceForm.deliveryCharge || 0) + Number(priceForm.codCharge || 0)).toFixed(2)}
                </Text>
              </View>
              <View>
                <Text style={[styles.label, { color: theme.textSecondary }]}>Adjustment Remarks</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary }]}
                  placeholder="e.g., Traffic waiver or heavy cargo adjustment"
                  placeholderTextColor={theme.textMuted}
                  value={priceForm.remarks}
                  onChangeText={(v) => setPriceForm({ ...priceForm, remarks: v })}
                />
              </View>
            </View>
            <View style={[styles.modalFooter, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                style={[styles.secondaryBtn, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
                onPress={() => setPriceEditOpen(false)}
              >
                <Text style={{ color: theme.textSecondary, fontWeight: "600", fontSize: 12 }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                onPress={handleUpdateOrderPrice}
              >
                <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 12 }}>Save Price</Text>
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

function KvRow({ label, value, bold, theme }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
      <Text style={{ fontSize: 12, color: theme.textMuted, fontWeight: bold ? "700" : "500" }}>
        {label}
      </Text>
      <Text
        style={{
          fontSize: bold ? 13 : 12,
          fontWeight: bold ? "800" : "600",
          color: theme.textPrimary,
        }}
      >
        {value}
      </Text>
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
  filterGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  orderCard: { padding: 14, borderRadius: 6, borderWidth: 1, gap: 6 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  smallBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 4, borderWidth: 1 },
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
  subBoxHeader: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 },
  subBoxTitle: { fontSize: 13, fontWeight: "700" },
  methodBadge: { padding: 6, borderRadius: 4, alignItems: "center", marginTop: 4 },
  microTitle: { fontSize: 11, fontWeight: "800", marginBottom: 4 },
  timelineWrapper: {
    flexDirection: "row",
    alignItems: "flex-start",
    position: "relative",
    minWidth: 460,
    paddingVertical: 4,
  },
  trackLineBg: { position: "absolute", top: 18, left: "8%", right: "8%", height: 4, zIndex: 1 },
  trackLineFill: { position: "absolute", top: 18, left: "8%", height: 4, zIndex: 2 },
  stepCol: { width: 76, alignItems: "center", zIndex: 3 },
  stepNode: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  label: { fontSize: 12, fontWeight: "700", marginBottom: 6 },
  input: {
    width: "100%",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 4,
    borderWidth: 1,
    fontSize: 13,
  },
  row2: { flexDirection: "row", gap: 10 },
  errBox: { padding: 10, borderRadius: 4 },
});
