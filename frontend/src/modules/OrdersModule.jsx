import React, { useState, useEffect } from "react";
import {
  Search,
  Filter,
  Eye,
  UserCheck,
  CheckSquare,
  XCircle,
  Plus,
  Calendar,
  Layers,
  MapPin,
  Scale,
  DollarSign,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  Map,
  Users,
  Truck,
  Activity,
  Compass,
  CheckCircle2,
  User,
  Edit2,
  Sparkles,
  Camera
} from "lucide-react";
import { api } from "../utils/api";
import { fetchMapAddressSuggestions } from "../utils/addressAndVision";
import LiveCameraDimensionScanner from "../components/LiveCameraDimensionScanner";
import AssignAgentModal from "../components/AssignAgentModal";
import { OBJECT_TYPE_OPTIONS } from "../utils/objectTypes";
import AiEtaCard from "../components/AiEtaCard";
import DeliveryChatPanel from "../components/DeliveryChatPanel";

export default function OrdersModule({
  searchQuery,
  setSearchQuery,
  createFormOpen,
  setCreateFormOpen,
  failedOnly = false,
}) {
  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);

  // Filters State
  const [statusFilter, setStatusFilter] = useState(failedOnly ? "FAILED" : "");
  const [typeFilter, setTypeFilter] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const [customerFilter, setCustomerFilter] = useState("");

  // Lists for dropdown options
  const [customers, setCustomers] = useState([]);

  // Modals state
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
  const [showPickupSuggestions, setShowPickupSuggestions] = useState(false);
  const [showDropSuggestions, setShowDropSuggestions] = useState(false);
  const [parcelPreview, setParcelPreview] = useState(null);
  const [cameraScannerOpen, setCameraScannerOpen] = useState(false);
  const [visionResult, setVisionResult] = useState(null);

  // Forms state
  const [newOrder, setNewOrder] = useState({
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
  const [overrideStatus, setOverrideStatus] = useState("PENDING");
  const [statusRemarks, setStatusRemarks] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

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
      console.error("Error loading dropdown data:", err);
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
        // Client side filtering for filters not supported by basic backend query params
        if (typeFilter) {
          list = list.filter((o) => o.orderType === typeFilter);
        }
        if (paymentFilter) {
          list = list.filter((o) => o.paymentType === paymentFilter);
        }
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

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    setErrorMessage("");
    try {
      if (
        !newOrder.customerId ||
        !newOrder.senderName.trim() ||
        !newOrder.senderPhone.trim() ||
        !newOrder.senderEmail.trim() ||
        !newOrder.pickupAddress ||
        !newOrder.receiverName.trim() ||
        !newOrder.receiverPhone.trim() ||
        !newOrder.receiverEmail.trim() ||
        !newOrder.dropAddress ||
        !newOrder.lengthCm ||
        !newOrder.widthCm ||
        !newOrder.heightCm ||
        !newOrder.actualWeight
      ) {
        setErrorMessage("Please fill all required customer, sender, receiver, and parcel fields.");
        return;
      }

      const payload = {
        customerId: Number(newOrder.customerId),
        senderName: newOrder.senderName.trim(),
        senderPhone: newOrder.senderPhone.trim(),
        senderEmail: newOrder.senderEmail.trim(),
        senderAddress: newOrder.pickupAddress.trim(),
        receiverName: newOrder.receiverName.trim(),
        receiverPhone: newOrder.receiverPhone.trim(),
        receiverEmail: newOrder.receiverEmail.trim(),
        receiverAddress: newOrder.dropAddress.trim(),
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
        ...(newOrder.customDeliveryCharge !== ""
          ? { customDeliveryCharge: Number(newOrder.customDeliveryCharge) }
          : {}),
        ...(newOrder.customCodCharge !== ""
          ? { customCodCharge: Number(newOrder.customCodCharge) }
          : {}),
      };

      const res = await api.createOrder(payload);
      if (res.success) {
        setCreateFormOpen(false);
        setAdminQuote(null);
        setPickupCoords(null);
        setDropCoords(null);
        setParcelPreview(null);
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
      if (value.trim().length < 3) {
        setPickupSuggestions([]);
        return;
      }
      const list = await fetchMapAddressSuggestions(value, geoapifyKey);
      setPickupSuggestions(list);
      setShowPickupSuggestions(true);
    } else {
      setNewOrder((prev) => ({ ...prev, dropAddress: value }));
      setDropCoords(null);
      if (value.trim().length < 3) {
        setDropSuggestions([]);
        return;
      }
      const list = await fetchMapAddressSuggestions(value, geoapifyKey);
      setDropSuggestions(list);
      setShowDropSuggestions(true);
    }
  };

  const handleSelectAdminSuggestion = (suggestion, type) => {
    if (type === "pickup") {
      setNewOrder((prev) => ({ ...prev, pickupAddress: suggestion.formatted }));
      setPickupCoords({ lat: suggestion.lat, lng: suggestion.lon });
      setPickupSuggestions([]);
      setShowPickupSuggestions(false);
    } else {
      setNewOrder((prev) => ({ ...prev, dropAddress: suggestion.formatted }));
      setDropCoords({ lat: suggestion.lat, lng: suggestion.lon });
      setDropSuggestions([]);
      setShowDropSuggestions(false);
    }
  };

  const handleAdminCameraDetected = (data) => {
    setCameraScannerOpen(false);
    setParcelPreview(data.snapshotDataUrl || null);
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
      setErrorMessage("Enter pickup/drop addresses and parcel dimensions/weight to compute automated quote.");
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
      setErrorMessage(err.message || "Failed to calculate automated quote.");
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

  const handleUpdateOrderPrice = async (e) => {
    e.preventDefault();
    try {
      const res = await api.updateOrderPrice(selectedOrder.id, {
        deliveryCharge: Number(priceForm.deliveryCharge),
        codCharge: Number(priceForm.codCharge || 0),
        remarks: priceForm.remarks,
      });
      if (res.success) {
        setPriceEditOpen(false);
        loadOrders();
        if (detailsOpen) {
          viewDetails(selectedOrder.id);
        }
      }
    } catch (err) {
      alert(err.message || "Error updating order price.");
    }
  };

  const handleOverrideStatus = async (e) => {
    e.preventDefault();
    try {
      const res = await api.updateOrderStatus(
        selectedOrder.id,
        overrideStatus,
        statusRemarks || `Status updated to ${overrideStatus}`
      );
      if (res.success) {
        setStatusOverrideOpen(false);
        setStatusRemarks("");
        loadOrders();
        // Update detail overlay if open
        if (detailsOpen) {
          viewDetails(selectedOrder.id);
        }
      }
    } catch (err) {
      alert(err.message || "Error updating status.");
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

  return (
    <div className="fade-in">
      <div className="page-title-section">
        <div>
          <h1 className="page-title">{failedOnly ? "Failed Deliveries Logger" : "Fulfillment Shipments"}</h1>
          <p className="page-subtitle">
            {failedOnly
              ? "Oversee and initiate retries on failed packages"
              : "Review transit status, override status logs, and configure drivers"}
          </p>
        </div>
        {!failedOnly && (
          <button className="btn btn-primary" onClick={() => setCreateFormOpen(true)}>
            <Plus size={16} /> Create Order
          </button>
        )}
      </div>

      {/* Filters Bar */}
      <div className="table-card">
        <div className="table-controls" style={{ gap: "12px" }}>
          <div className="table-filters" style={{ width: "100%", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px" }}>
            <div className="header-search" style={{ width: "100%", maxWidth: "240px" }}>
              <Search className="header-search-icon" />
              <input
                type="text"
                placeholder="Search order code..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            {!failedOnly && (
              <select
                className="filter-select"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Statuses</option>
                <option value="PENDING">Pending</option>
                <option value="ASSIGNED">Assigned</option>
                <option value="PICKED_UP">Picked Up</option>
                <option value="IN_TRANSIT">In Transit</option>
                <option value="OUT_FOR_DELIVERY">Out for Delivery</option>
                <option value="DELIVERED">Delivered</option>
                <option value="FAILED">Failed</option>
              </select>
            )}

            <select
              className="filter-select"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Segments</option>
              <option value="B2B">B2B Business</option>
              <option value="B2C">B2C Retail</option>
            </select>

            <select
              className="filter-select"
              value={paymentFilter}
              onChange={(e) => {
                setPaymentFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Payments</option>
              <option value="PREPAID">Prepaid</option>
              <option value="COD">COD Surcharge</option>
            </select>

            <select
              className="filter-select"
              value={customerFilter}
              onChange={(e) => {
                setCustomerFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Customers</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.firstName} {c.lastName}
                </option>
              ))}
            </select>
          </div>

          <div className="pagination-info" style={{ fontWeight: "600" }}>
            Total Found: {total} Shipments
          </div>
        </div>

        {/* Data Table */}
        <div className="table-container">
          {loading ? (
            <div style={{ padding: "40px", textAlignment: "center", display: "flex", justifyContent: "center" }}>
              <Activity className="animate-spin" size={32} style={{ animation: "pulse 1.5s infinite" }} />
            </div>
          ) : orders.length === 0 ? (
            <div style={{ padding: "40px", textAlignment: "center", color: "var(--text-muted)" }}>
              No shipments matching these filters were found in the database.
            </div>
          ) : (
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Actions</th>
                  <th>Customer Name</th>
                  <th>Pickup Address</th>
                  <th>Drop Address</th>
                  <th>Segment</th>
                  <th>Payment</th>
                  <th>Assigned Driver</th>
                  <th>Billable Wt (KG)</th>
                  <th>Shipment Fee</th>
                  <th>Status</th>
                  <th>Order Date</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td style={{ fontWeight: "700", color: "var(--primary)" }}>{order.orderNumber}</td>
                    <td>
                      <div className="action-buttons">
                        <button
                          className="btn btn-secondary btn-icon"
                          title="View Details"
                          onClick={() => viewDetails(order.id)}
                        >
                          <Eye size={16} />
                        </button>
                        <button
                          className="btn btn-secondary btn-icon"
                          title="Track Order"
                          onClick={() => viewTracking(order.id)}
                        >
                          <Compass size={16} />
                        </button>
                        <button
                          className="btn btn-secondary btn-icon"
                          title={order.status === "DELIVERED" ? "Delivered orders cannot be reassigned" : "Reassign Driver"}
                          disabled={order.status === "DELIVERED"}
                          style={{ opacity: order.status === "DELIVERED" ? 0.45 : 1, cursor: order.status === "DELIVERED" ? "not-allowed" : "pointer" }}
                          onClick={() => {
                            if (order.status === "DELIVERED") return;
                            setSelectedOrder(order);
                            setAssignAgentOpen(true);
                          }}
                        >
                          <UserCheck size={16} />
                        </button>
                        <button
                          className="btn btn-secondary btn-icon"
                          title="Override Status"
                          onClick={() => {
                            setSelectedOrder(order);
                            setOverrideStatus(order.status);
                            setStatusOverrideOpen(true);
                          }}
                        >
                          <CheckSquare size={16} />
                        </button>
                        <button
                          className="btn btn-secondary btn-icon"
                          title="Edit Shipment Price"
                          onClick={() => openPriceEditModal(order)}
                        >
                          <DollarSign size={16} />
                        </button>
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: "600" }}>
                        {order.senderName || (order.customer ? `${order.customer.firstName} ${order.customer.lastName}` : "System User")}
                      </div>
                      {order.receiverName && (
                        <div style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                          → {order.receiverName}
                        </div>
                      )}
                    </td>
                    <td style={{ maxWidth: "180px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {order.pickupAddressLine}
                    </td>
                    <td style={{ maxWidth: "180px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {order.dropAddressLine}
                    </td>
                    <td style={{ fontWeight: "600" }}>{order.orderType}</td>
                    <td>
                      <span
                        style={{
                          fontSize: "0.75rem",
                          fontWeight: "700",
                          color: order.paymentType === "COD" ? "var(--status-pending)" : "var(--primary)",
                        }}
                      >
                        {order.paymentType}
                      </span>
                    </td>
                    <td>
                      {order.assignedAgent ? (
                        <span style={{ fontWeight: "500" }}>
                          {order.assignedAgent.firstName} {order.assignedAgent.lastName}
                        </span>
                      ) : (
                        <button
                          className="btn btn-secondary"
                          style={{ padding: "4px 8px", fontSize: "0.75rem" }}
                          onClick={() => {
                            setSelectedOrder(order);
                            setAssignAgentOpen(true);
                          }}
                        >
                          Assign Agent
                        </button>
                      )}
                    </td>
                    <td style={{ fontWeight: "600" }}>{Number(order.billableWeight).toFixed(2)} KG</td>
                    <td style={{ fontWeight: "700" }}>₹{Number(order.totalAmount).toFixed(2)}</td>
                    <td>
                      <span className={`status-badge ${order.status.toLowerCase()}`}>{order.status}</span>
                    </td>
                    <td>{new Date(order.createdAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination Footer */}
        <div className="table-pagination">
          <span className="pagination-info">
            Page {page} of {totalPages || 1}
          </span>
          <div className="pagination-actions">
            <button
              className="btn btn-secondary"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft size={16} /> Prev
            </button>
            <button
              className="btn btn-secondary"
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
            >
              Next <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Slide-out Order Details Overlay */}
      {detailsOpen && selectedOrder && (
        <div className="modal-backdrop" onClick={() => setDetailsOpen(false)}>
          <div
            className="modal-content"
            style={{ maxWidth: "720px" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <span className="modal-title">Shipment: {selectedOrder.orderNumber}</span>
                <span
                  className={`status-badge ${selectedOrder.status.toLowerCase()}`}
                  style={{ marginLeft: "12px" }}
                >
                  {selectedOrder.status}
                </span>
              </div>
              <button
                className="btn btn-secondary btn-icon"
                onClick={() => setDetailsOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="modal-body">
              {/* Info Blocks Grid */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px", marginBottom: "24px" }}>
                <div style={{ border: "1px solid var(--border)", padding: "16px", borderRadius: "var(--radius-md)", backgroundColor: "var(--bg-app)" }}>
                  <h4 style={{ fontSize: "0.85rem", fontWeight: "700", marginBottom: "10px", display: "flex", alignItems: "center", gap: "6px" }}>
                    <Users size={16} className="text-primary" /> Sender & Booking Customer
                  </h4>
                  <p style={{ fontSize: "0.8rem", fontWeight: "700", color: "var(--text-primary)" }}>
                    Sender: {selectedOrder.senderName || `${selectedOrder.customer?.firstName || ""} ${selectedOrder.customer?.lastName || ""}`.trim()}
                  </p>
                  <p style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "4px" }}>
                    Contact: {selectedOrder.senderPhone || selectedOrder.customer?.phone} • {selectedOrder.senderEmail || selectedOrder.customer?.email}
                  </p>
                  <p style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: "6px" }}>
                    Booked By Account: {selectedOrder.customer?.firstName} {selectedOrder.customer?.lastName} ({selectedOrder.customer?.email})
                  </p>
                </div>

                <div style={{ border: "1px solid var(--border)", padding: "16px", borderRadius: "var(--radius-md)", backgroundColor: "var(--bg-app)" }}>
                  <h4 style={{ fontSize: "0.85rem", fontWeight: "700", marginBottom: "10px", display: "flex", alignItems: "center", gap: "6px" }}>
                    <Truck size={16} className="text-primary" /> Receiver & Delivery Partner
                  </h4>
                  <p style={{ fontSize: "0.8rem", fontWeight: "700", color: "var(--text-primary)" }}>
                    Receiver: {selectedOrder.receiverName || "Recipient"}
                  </p>
                  <p style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "4px" }}>
                    Contact: {selectedOrder.receiverPhone || "N/A"} • {selectedOrder.receiverEmail || "N/A"}
                  </p>
                  <div style={{ marginTop: "8px", paddingTop: "8px", borderTop: "1px dashed var(--border)" }}>
                    {selectedOrder.assignedAgent ? (
                      <p style={{ fontSize: "0.74rem", color: "var(--text-secondary)" }}>
                        Agent: <strong>{selectedOrder.assignedAgent.firstName} {selectedOrder.assignedAgent.lastName}</strong> ({selectedOrder.assignedAgent.phone})
                      </p>
                    ) : (
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                        <span style={{ fontSize: "0.75rem", color: "var(--status-failed-text)", fontWeight: "600" }}>No driver assigned</span>
                        <button
                          className="btn btn-primary"
                          style={{ padding: "4px 8px", fontSize: "0.72rem" }}
                          onClick={() => setAssignAgentOpen(true)}
                        >
                          Assign Driver
                        </button>
                      </div>
                    )}
                    {selectedOrder.status === "DELIVERED" && selectedOrder.deliveredToName && (
                      <p style={{ fontSize: "0.72rem", color: "var(--status-delivered)", fontWeight: "700", marginTop: "4px" }}>
                        Confirmed Delivered To: {selectedOrder.deliveredToName}
                        {selectedOrder.deliveryConfirmedAt ? ` (${new Date(selectedOrder.deliveryConfirmedAt).toLocaleString()})` : ""}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Pickup & Drop Addresses */}
              <div style={{ border: "1px solid var(--border)", padding: "16px", borderRadius: "var(--radius-md)", marginBottom: "24px" }}>
                <h4 style={{ fontSize: "0.85rem", fontWeight: "700", marginBottom: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
                  <MapPin size={16} className="text-primary" /> Routing Terminals
                </h4>
                <div style={{ display: "flex", flexDirection: "column", gap: "10px", fontSize: "0.8rem" }}>
                  <div>
                    <span style={{ fontWeight: "700", color: "var(--status-out-for-delivery-text)" }}>PICKUP:</span>{" "}
                    {selectedOrder.pickupAddressLine} (Pincode: {selectedOrder.pickupPincode})
                  </div>
                  <div style={{ borderTop: "1px solid var(--border)", paddingTop: "8px" }}>
                    <span style={{ fontWeight: "700", color: "var(--status-failed-text)" }}>DROP:</span>{" "}
                    {selectedOrder.dropAddressLine} (Pincode: {selectedOrder.dropPincode})
                  </div>
                </div>
              </div>

              {/* Weight, Volume, Pricing breakdown */}
              <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: "20px", marginBottom: "24px" }}>
                <div style={{ border: "1px solid var(--border)", padding: "16px", borderRadius: "var(--radius-md)" }}>
                  <h4 style={{ fontSize: "0.85rem", fontWeight: "700", marginBottom: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
                    <Scale size={16} className="text-primary" /> Physical Dimensions
                  </h4>
                  <table style={{ width: "100%", fontSize: "0.75rem", borderCollapse: "collapse" }}>
                    <tbody>
                      <tr style={{ borderBottom: "1px solid var(--border)" }}>
                        <td style={{ padding: "6px 0", color: "var(--text-muted)" }}>Package Size</td>
                        <td style={{ textAlign: "right", fontWeight: "600" }}>
                          {Number(selectedOrder.lengthCm)} × {Number(selectedOrder.widthCm)} × {Number(selectedOrder.heightCm)} cm
                        </td>
                      </tr>
                      <br />
                      <tr style={{ borderBottom: "1px solid var(--border)" }}>
                        <td style={{ padding: "6px 0", color: "var(--text-muted)" }}>Actual Weight</td>
                        <td style={{ textAlign: "right", fontWeight: "600" }}>{Number(selectedOrder.actualWeight).toFixed(2)} KG</td>
                      </tr>
                      <tr style={{ borderBottom: "1px solid var(--border)" }}>
                        <td style={{ padding: "6px 0", color: "var(--text-muted)" }}>Volumetric Weight</td>
                        <td style={{ textAlign: "right", fontWeight: "600" }}>{Number(selectedOrder.volumetricWeight).toFixed(2)} KG</td>
                      </tr>
                      <tr>
                        <td style={{ padding: "6px 0", fontWeight: "700", color: "var(--primary)" }}>Billable Weight</td>
                        <td style={{ textAlign: "right", fontWeight: "800", color: "var(--primary)" }}>
                          {Number(selectedOrder.billableWeight).toFixed(2)} KG
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div style={{ border: "1px solid var(--border)", padding: "16px", borderRadius: "var(--radius-md)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                    <h4 style={{ fontSize: "0.85rem", fontWeight: "700", margin: 0, display: "flex", alignItems: "center", gap: "6px" }}>
                      <DollarSign size={16} className="text-primary" /> Invoice Breakdown
                    </h4>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: "4px 10px", fontSize: "0.72rem" }}
                      onClick={() => openPriceEditModal(selectedOrder)}
                    >
                      <Edit2 size={12} /> Edit Price
                    </button>
                  </div>
                  <table style={{ width: "100%", fontSize: "0.75rem", borderCollapse: "collapse" }}>
                    <tbody>
                      <tr style={{ borderBottom: "1px solid var(--border)" }}>
                        <td style={{ padding: "6px 0", color: "var(--text-muted)" }}>Delivery Fee</td>
                        <td style={{ textAlign: "right", fontWeight: "600" }}>₹{Number(selectedOrder.deliveryCharge).toFixed(2)}</td>
                      </tr>
                      <tr style={{ borderBottom: "1px solid var(--border)" }}>
                        <td style={{ padding: "6px 0", color: "var(--text-muted)" }}>COD Surcharge</td>
                        <td style={{ textAlign: "right", fontWeight: "600" }}>₹{Number(selectedOrder.codCharge).toFixed(2)}</td>
                      </tr>
                      <tr>
                        <td style={{ padding: "6px 0", fontWeight: "700", color: "var(--text-primary)" }}>Total Amount</td>
                        <td style={{ textAlign: "right", fontWeight: "800", color: "var(--text-primary)", fontSize: "0.9rem" }}>
                          ₹{Number(selectedOrder.totalAmount).toFixed(2)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <div style={{ marginTop: "12px", padding: "6px", backgroundColor: "var(--primary-light)", borderRadius: "var(--radius-sm)", fontSize: "0.7rem", textAlign: "center", color: "var(--primary)", fontWeight: "600" }}>
                    Method: {selectedOrder.paymentType} • Segment: {selectedOrder.orderType}
                  </div>
                </div>
              </div>

              <AiEtaCard orderId={selectedOrder.id} status={selectedOrder.status} title="AI Multi-Factor Delivery ETA" />

              <DeliveryChatPanel
                orderId={selectedOrder.id}
                orderStatus={selectedOrder.status}
                title="Delivery Chat History (Admin Reference)"
              />

              {/* Vertical timeline (Immutable logs) */}
              <div>
                <h4 style={{ fontSize: "0.85rem", fontWeight: "800", marginBottom: "14px" }}>
                  Immutable Tracking History
                </h4>
                {selectedOrder.trackingHistory && selectedOrder.trackingHistory.length > 0 ? (
                  <div className="timeline-container">
                    {selectedOrder.trackingHistory.map((item) => (
                      <div className="timeline-event" key={item.id}>
                        <div className={`timeline-badge ${item.status.toLowerCase()}`} />
                        <div className="timeline-event-content">
                          <div className="timeline-event-header">
                            <span className="timeline-event-title">{item.status}</span>
                            <span className="timeline-event-time">
                              {new Date(item.createdAt).toLocaleString()}
                            </span>
                          </div>
                          {item.remarks && <p className="timeline-event-remarks">{item.remarks}</p>}
                          <div className="timeline-event-operator">
                            Updated By: {item.updatedBy?.firstName} {item.updatedBy?.lastName} ({item.updatedBy?.role})
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>No tracking updates found.</p>
                )}
              </div>

              {/* Assignment Audit History */}
              <div style={{ marginTop: "24px" }}>
                <h4 style={{ fontSize: "0.85rem", fontWeight: "800", marginBottom: "12px" }}>
                  Agent Assignment History
                </h4>
                {selectedOrder.assignmentHistory && selectedOrder.assignmentHistory.length > 0 ? (
                  <div style={{ display: "grid", gap: "8px" }}>
                    {selectedOrder.assignmentHistory.map((entry) => (
                      <div
                        key={entry.id}
                        style={{
                          border: "1px solid var(--border)",
                          borderRadius: "var(--radius-sm)",
                          padding: "10px 12px",
                          backgroundColor: "var(--bg-app)",
                          fontSize: "0.75rem",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", fontWeight: "700" }}>
                          <span>
                            {entry.agent
                              ? `${entry.agent.firstName} ${entry.agent.lastName}`
                              : `Agent #${entry.agentId}`}{" "}
                            ({entry.assignmentMode}
                            {entry.score != null ? ` • Score ${Number(entry.score).toFixed(1)}/100` : ""})
                          </span>
                          <span style={{ color: "var(--text-muted)", fontWeight: "500" }}>
                            {new Date(entry.createdAt).toLocaleString()}
                          </span>
                        </div>
                        {entry.overrideReason && (
                          <p style={{ color: "#b45309", marginTop: "4px", fontWeight: "600" }}>
                            Override reason: {entry.overrideReason}
                          </p>
                        )}
                        {Array.isArray(entry.selectionReasons) && entry.selectionReasons.length > 0 && (
                          <p style={{ color: "var(--text-secondary)", marginTop: "4px" }}>
                            {entry.selectionReasons.join(" • ")}
                          </p>
                        )}
                        {entry.assignedBy && (
                          <div style={{ color: "var(--text-muted)", marginTop: "4px" }}>
                            By {entry.assignedBy.firstName} {entry.assignedBy.lastName}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                    No assignment history recorded yet.
                  </p>
                )}
              </div>
            </div>

            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setDetailsOpen(false)}>
                Close Panel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Intelligent Assign Agent Modal */}
      <AssignAgentModal
        isOpen={assignAgentOpen && Boolean(selectedOrder)}
        order={selectedOrder}
        onClose={() => setAssignAgentOpen(false)}
        onAssigned={(updatedOrder) => {
          loadOrders();
          if (detailsOpen && selectedOrder?.id === updatedOrder?.id) {
            viewDetails(updatedOrder.id);
          }
        }}
      />

      {/* Status Override Modal */}
      {statusOverrideOpen && selectedOrder && (
        <div className="modal-backdrop" onClick={() => setStatusOverrideOpen(false)}>
          <form
            onSubmit={handleOverrideStatus}
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <span className="modal-title">Override Status - {selectedOrder.orderNumber}</span>
              <button
                type="button"
                className="btn btn-secondary btn-icon"
                onClick={() => setStatusOverrideOpen(false)}
              >
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label className="form-label">Select Logistics Stage</label>
                <select
                  className="form-input"
                  value={overrideStatus}
                  onChange={(e) => setOverrideStatus(e.target.value)}
                >
                  <option value="PENDING">PENDING (Unassigned)</option>
                  <option value="ASSIGNED">ASSIGNED (Driver allocated)</option>
                  <option value="PICKED_UP">PICKED_UP (Received at center)</option>
                  <option value="IN_TRANSIT">IN_TRANSIT (Between hubs)</option>
                  <option value="OUT_FOR_DELIVERY">OUT_FOR_DELIVERY (Last-mile courier)</option>
                  <option value="DELIVERED">DELIVERED (Handed over)</option>
                  <option value="FAILED">FAILED (Fulfillment failure)</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Audit Trail Remarks / Reasons</label>
                <textarea
                  className="form-input"
                  style={{ minHeight: "80px", resize: "vertical" }}
                  placeholder="Enter manual change description (e.g., Customer rescheduled, package status verified manually)"
                  value={statusRemarks}
                  onChange={(e) => setStatusRemarks(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setStatusOverrideOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Override Status
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Order Modal */}
      {createFormOpen && (
        <div className="modal-backdrop" onClick={() => setCreateFormOpen(false)}>
          <form
            onSubmit={handleCreateOrder}
            className="modal-content"
            style={{ maxWidth: "620px" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <span className="modal-title">Book New Shipment Cargo</span>
              <button
                type="button"
                className="btn btn-secondary btn-icon"
                onClick={() => setCreateFormOpen(false)}
              >
                ✕
              </button>
            </div>
            <div className="modal-body">
                {errorMessage && <div className="auth-error">{errorMessage}</div>}

                <div className="form-group">
                  <label className="form-label">Select Booking Customer Account *</label>
                  <select
                    className="form-input"
                    value={newOrder.customerId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      const matched = customers.find((c) => String(c.id) === String(cid));
                      setNewOrder((prev) => ({
                        ...prev,
                        customerId: cid,
                        senderName: matched ? `${matched.firstName} ${matched.lastName}`.trim() : prev.senderName,
                        senderPhone: matched?.phone || prev.senderPhone,
                        senderEmail: matched?.email || prev.senderEmail,
                      }));
                    }}
                    required
                  >
                    <option value="">-- Choose Customer --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.firstName} {c.lastName} ({c.email})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Sender Details */}
                <div style={{ padding: "10px", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-app)", marginBottom: "12px" }}>
                  <div style={{ fontSize: "0.74rem", fontWeight: "800", color: "var(--primary)", marginBottom: "8px", textTransform: "uppercase" }}>
                    Sender (Pickup Party)
                  </div>
                  <div className="form-group row" style={{ marginBottom: "8px" }}>
                    <div>
                      <label className="form-label">Sender Name *</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Sender full name"
                        value={newOrder.senderName}
                        onChange={(e) => setNewOrder({ ...newOrder, senderName: e.target.value })}
                        required
                      />
                    </div>
                    <div>
                      <label className="form-label">Sender Contact *</label>
                      <input
                        type="tel"
                        className="form-input"
                        placeholder="10-digit phone"
                        value={newOrder.senderPhone}
                        onChange={(e) => setNewOrder({ ...newOrder, senderPhone: e.target.value })}
                        required
                      />
                    </div>
                  </div>
                  <div className="form-group" style={{ marginBottom: "8px" }}>
                    <label className="form-label">Sender Email *</label>
                    <input
                      type="email"
                      className="form-input"
                      placeholder="sender@gmail.com"
                      value={newOrder.senderEmail}
                      onChange={(e) => setNewOrder({ ...newOrder, senderEmail: e.target.value })}
                      required
                    />
                  </div>
                  <div className="form-group" style={{ position: "relative", marginBottom: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                      <label className="form-label" style={{ marginBottom: 0 }}>Sender Complete Pickup Address *</label>
                      <span style={{ fontSize: "0.7rem", fontWeight: "700", color: pickupCoords?.lat ? "var(--status-delivered)" : "var(--text-muted)" }}>
                        {pickupCoords?.lat ? "✓ Map Coordinates Set" : "Optional: pick map suggestion"}
                      </span>
                    </div>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Type street/landmark and select map suggestion..."
                      value={newOrder.pickupAddress}
                      onChange={(e) => handleAdminAddressChange(e.target.value, "pickup")}
                      onFocus={() => setShowPickupSuggestions(true)}
                      onBlur={() => setTimeout(() => setShowPickupSuggestions(false), 200)}
                      required
                    />
                    {showPickupSuggestions && pickupSuggestions.length > 0 && (
                      <div style={{ position: "absolute", top: "100%", left: 0, right: 0, backgroundColor: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", zIndex: 1000, maxHeight: "170px", overflowY: "auto", boxShadow: "0 4px 12px rgba(0,0,0,0.12)" }}>
                        {pickupSuggestions.map((s, idx) => (
                          <div
                            key={idx}
                            onMouseDown={() => handleSelectAdminSuggestion(s, "pickup")}
                            style={{ padding: "8px 10px", cursor: "pointer", fontSize: "0.76rem", borderBottom: idx === pickupSuggestions.length - 1 ? "none" : "1px solid var(--border)" }}
                          >
                            {s.formatted}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Receiver Details */}
                <div style={{ padding: "10px", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-app)", marginBottom: "12px" }}>
                  <div style={{ fontSize: "0.74rem", fontWeight: "800", color: "var(--primary)", marginBottom: "8px", textTransform: "uppercase" }}>
                    Receiver (Delivery Party)
                  </div>
                  <div className="form-group row" style={{ marginBottom: "8px" }}>
                    <div>
                      <label className="form-label">Receiver Name *</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Receiver full name"
                        value={newOrder.receiverName}
                        onChange={(e) => setNewOrder({ ...newOrder, receiverName: e.target.value })}
                        required
                      />
                    </div>
                    <div>
                      <label className="form-label">Receiver Contact *</label>
                      <input
                        type="tel"
                        className="form-input"
                        placeholder="10-digit phone"
                        value={newOrder.receiverPhone}
                        onChange={(e) => setNewOrder({ ...newOrder, receiverPhone: e.target.value })}
                        required
                      />
                    </div>
                  </div>
                  <div className="form-group" style={{ marginBottom: "8px" }}>
                    <label className="form-label">Receiver Email *</label>
                    <input
                      type="email"
                      className="form-input"
                      placeholder="receiver@gmail.com"
                      value={newOrder.receiverEmail}
                      onChange={(e) => setNewOrder({ ...newOrder, receiverEmail: e.target.value })}
                      required
                    />
                  </div>
                  <div className="form-group" style={{ position: "relative", marginBottom: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                      <label className="form-label" style={{ marginBottom: 0 }}>Receiver Complete Delivery Address *</label>
                      <span style={{ fontSize: "0.7rem", fontWeight: "700", color: dropCoords?.lat ? "var(--status-delivered)" : "var(--status-pending)" }}>
                        {dropCoords?.lat ? "✓ Verified on Map" : "Pick from map suggestions"}
                      </span>
                    </div>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Type street/landmark and select map suggestion..."
                      value={newOrder.dropAddress}
                      onChange={(e) => handleAdminAddressChange(e.target.value, "drop")}
                      onFocus={() => setShowDropSuggestions(true)}
                      onBlur={() => setTimeout(() => setShowDropSuggestions(false), 200)}
                      required
                    />
                    {showDropSuggestions && dropSuggestions.length > 0 && (
                      <div style={{ position: "absolute", top: "100%", left: 0, right: 0, backgroundColor: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", zIndex: 1000, maxHeight: "170px", overflowY: "auto", boxShadow: "0 4px 12px rgba(0,0,0,0.12)" }}>
                        {dropSuggestions.map((s, idx) => (
                          <div
                            key={idx}
                            onMouseDown={() => handleSelectAdminSuggestion(s, "drop")}
                            style={{ padding: "8px 10px", cursor: "pointer", fontSize: "0.76rem", borderBottom: idx === dropSuggestions.length - 1 ? "none" : "1px solid var(--border)" }}
                          >
                            {s.formatted}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Optional Real-Time Live Camera Dimension Detection */}
                <div style={{ padding: "12px", border: "1px dashed var(--border)", borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-app)", marginBottom: "14px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.78rem", fontWeight: "700" }}>
                      <Camera size={15} className="text-primary" />
                      <span>Live Camera Dimension Scanner (Optional)</span>
                    </div>
                    <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: "4px 10px", fontSize: "0.72rem" }}
                        onClick={() => setCameraScannerOpen(true)}
                      >
                        <Camera size={13} /> {visionResult ? "Re-Scan via Camera" : "Scan via Camera"}
                      </button>
                      {parcelPreview && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: "4px 8px", fontSize: "0.7rem" }}
                          onClick={() => { setParcelPreview(null); setVisionResult(null); }}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  {(parcelPreview || visionResult) && (
                    <div style={{ display: "flex", gap: "10px", alignItems: "center", marginTop: "8px" }}>
                      {parcelPreview && (
                        <img src={parcelPreview} alt="Scanned parcel" style={{ width: "48px", height: "48px", objectFit: "cover", borderRadius: "6px", border: "1px solid var(--border)" }} />
                      )}
                      {visionResult && (
                        <div style={{ fontSize: "0.72rem", flex: 1 }}>
                          <div style={{ fontWeight: "700", color: "var(--primary)" }}>
                            {visionResult.packageType} • {visionResult.lengthCm}×{visionResult.widthCm}×{visionResult.heightCm} cm ({visionResult.confidence})
                          </div>
                          <div style={{ color: "var(--text-muted)" }}>{visionResult.reasoning}</div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <LiveCameraDimensionScanner
                  isOpen={cameraScannerOpen}
                  onClose={() => setCameraScannerOpen(false)}
                  onDetected={handleAdminCameraDetected}
                />

                <div className="form-group row">
                  <div>
                    <label className="form-label">Length (cm) *</label>
                    <input
                      type="number"
                      step="0.1"
                      className="form-input"
                      value={newOrder.lengthCm}
                      onChange={(e) => setNewOrder({ ...newOrder, lengthCm: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className="form-label">Width (cm) *</label>
                    <input
                      type="number"
                      step="0.1"
                      className="form-input"
                      value={newOrder.widthCm}
                      onChange={(e) => setNewOrder({ ...newOrder, widthCm: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div className="form-group row">
                  <div>
                    <label className="form-label">Height (cm) *</label>
                    <input
                      type="number"
                      step="0.1"
                      className="form-input"
                      value={newOrder.heightCm}
                      onChange={(e) => setNewOrder({ ...newOrder, heightCm: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className="form-label">Actual Weight (KG) *</label>
                    <input
                      type="number"
                      step="0.01"
                      className="form-input"
                      value={newOrder.actualWeight}
                      onChange={(e) => setNewOrder({ ...newOrder, actualWeight: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div className="form-group row">
                  <div>
                    <label className="form-label">Client Segment *</label>
                    <select
                      className="form-input"
                      value={newOrder.orderType}
                      onChange={(e) => setNewOrder({ ...newOrder, orderType: e.target.value })}
                    >
                      <option value="B2C">B2C Retail</option>
                      <option value="B2B">B2B Business</option>
                    </select>
                  </div>
                  <div>
                    <label className="form-label">Payment Category *</label>
                    <select
                      className="form-input"
                      value={newOrder.paymentType}
                      onChange={(e) => setNewOrder({ ...newOrder, paymentType: e.target.value })}
                    >
                      <option value="PREPAID">Prepaid</option>
                      <option value="COD">Cash on Delivery (COD)</option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Object Type (Category Base Price) *</label>
                  <select
                    className="form-input"
                    value={newOrder.objectType}
                    onChange={(e) => setNewOrder({ ...newOrder, objectType: e.target.value })}
                  >
                    {OBJECT_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label} (₹{opt.basePrice})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Automated Pricing Preview + Admin Editable Override */}
                <div style={{ padding: "14px", border: "1px solid var(--border)", borderRadius: "var(--radius-md)", backgroundColor: "var(--bg-app)", marginTop: "8px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px", gap: "8px" }}>
                    <span style={{ fontSize: "0.8rem", fontWeight: "800", display: "inline-flex", alignItems: "center", gap: "6px" }}>
                      <Sparkles size={15} className="text-primary" /> Automated Pricing & Override
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: "5px 10px", fontSize: "0.74rem" }}
                      onClick={handleCalculateAdminQuote}
                      disabled={estimatingQuote}
                    >
                      {estimatingQuote ? "Evaluating..." : "Calculate Automated Quote"}
                    </button>
                  </div>

                  {adminQuote?.aiPricing && (
                    <div style={{ fontSize: "0.72rem", marginBottom: "10px", padding: "8px 10px", borderRadius: "var(--radius-sm)", backgroundColor: "var(--surface)", border: "1px solid var(--border)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                        <strong>{adminQuote.objectType || newOrder.objectType} • {adminQuote.aiPricing.telemetry?.distanceKm} km ({adminQuote.aiPricing.telemetry?.trafficLevel} traffic)</strong>
                        <span style={{ color: "var(--primary)", fontWeight: "700" }}>Suggested: ₹{adminQuote.totalAmount}</span>
                      </div>
                      <div style={{ color: "var(--text-secondary)", marginBottom: "4px" }}>
                        Category ₹{adminQuote.categoryBasePrice ?? adminQuote.aiPricing.categoryBasePrice} + Predicted ₹{adminQuote.predictedCost ?? adminQuote.aiPricing.predictedCost} + Distance ₹{adminQuote.distanceCharge ?? adminQuote.aiPricing.distanceCharge}
                      </div>
                      <div style={{ color: "var(--text-muted)", fontStyle: "italic" }}>{adminQuote.aiPricing.reasoningSummary}</div>
                    </div>
                  )}

                  {adminQuote?.etaPrediction && (
                    <div style={{ marginBottom: "10px" }}>
                      <AiEtaCard eta={adminQuote.etaPrediction} compact title="Estimated Delivery ETA" />
                    </div>
                  )}

                  <div className="form-group row" style={{ marginBottom: 0 }}>
                    <div>
                      <label className="form-label">Custom Delivery Fee (₹)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="form-input"
                        placeholder="Auto-Calculated if blank"
                        value={newOrder.customDeliveryCharge}
                        onChange={(e) => setNewOrder({ ...newOrder, customDeliveryCharge: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="form-label">Custom COD Fee (₹)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="form-input"
                        placeholder="Auto Policy Fee if blank"
                        value={newOrder.customCodCharge}
                        onChange={(e) => setNewOrder({ ...newOrder, customCodCharge: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setCreateFormOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Confirm Shipment Booking
                </button>
              </div>
            </form>
        </div>
      )}

      {/* Track Order Modal */}
      {trackingOpen && selectedOrder && (() => {
        const steps = [
          { label: "Order Created", key: "PENDING" },
          { label: "Agent Assigned", key: "ASSIGNED" },
          { label: "Picked Up", key: "PICKED_UP" },
          { label: "In Transit", key: "IN_TRANSIT" },
          { label: "Out For Delivery", key: "OUT_FOR_DELIVERY" },
          { label: "Delivered", key: "DELIVERED" }
        ];

        const getStepIndex = (status) => {
          if (status === "FAILED" || status === "CANCELLED") return -1;
          return steps.findIndex(s => s.key === status);
        };

        const currentStepIdx = getStepIndex(selectedOrder.status);

        return (
          <div className="modal-backdrop" onClick={() => setTrackingOpen(false)}>
            <div
              className="modal-content"
              style={{ maxWidth: "780px" }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <div>
                  <span className="modal-title" style={{ fontSize: "1.1rem", fontWeight: "900" }}>Track Shipment: {selectedOrder.orderNumber}</span>
                  <span
                    className={`status-badge ${selectedOrder.status.toLowerCase()}`}
                    style={{ marginLeft: "12px" }}
                  >
                    {selectedOrder.status}
                  </span>
                </div>
                <button
                  className="btn btn-secondary btn-icon"
                  onClick={() => setTrackingOpen(false)}
                >
                  ✕
                </button>
              </div>

              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "24px", padding: "20px" }}>
                {/* Horizontal Progress Timeline */}
                <div className="table-card" style={{ padding: "24px 16px 34px 16px", border: "1px solid var(--border)", borderRadius: "var(--radius-md)", backgroundColor: "var(--bg-app)", position: "relative" }}>
                  <div style={{ position: "relative", display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
                    {/* Background Track Line */}
                    <div style={{
                      position: "absolute",
                      top: "16px",
                      left: "5%",
                      right: "5%",
                      height: "4px",
                      backgroundColor: "var(--border)",
                      zIndex: 1
                    }}></div>

                    {/* Completed Progress Line */}
                    {currentStepIdx >= 0 && (
                      <div style={{
                        position: "absolute",
                        top: "16px",
                        left: "5%",
                        width: `${(currentStepIdx / (steps.length - 1)) * 90}%`,
                        height: "4px",
                        backgroundColor: selectedOrder.status === "FAILED" ? "#ef4444" : "var(--primary)",
                        zIndex: 2,
                        transition: "width 0.4s ease"
                      }}></div>
                    )}

                    {/* Steps */}
                    {steps.map((s, idx) => {
                      const isPast = currentStepIdx >= idx;
                      const isCurrent = currentStepIdx === idx;
                      const isFailed = selectedOrder.status === "FAILED" && idx === 5;
                      
                      let stepColor = "var(--border)";
                      let textWeight = "500";
                      let textColor = "var(--text-muted)";
                      
                      if (isCurrent) {
                        stepColor = isFailed ? "#ef4444" : "var(--primary)";
                        textWeight = "800";
                        textColor = "var(--text-primary)";
                      } else if (isPast) {
                        stepColor = isFailed ? "#ef4444" : "#10b981";
                        textWeight = "700";
                        textColor = "var(--text-secondary)";
                      }

                      return (
                        <div key={idx} style={{
                          position: "relative",
                          zIndex: 3,
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          width: "16%"
                        }}>
                          {/* Step Icon Node */}
                          <div style={{
                            width: "32px",
                            height: "32px",
                            borderRadius: "50%",
                            backgroundColor: isCurrent ? "var(--bg-card)" : (isPast ? stepColor : "var(--bg-app)"),
                            border: `3px solid ${isCurrent ? stepColor : (isPast ? "transparent" : "var(--border)")}`,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: isPast && !isCurrent ? "#ffffff" : stepColor,
                            boxShadow: isCurrent ? `0 0 10px ${stepColor}80` : "none",
                            transition: "all 0.3s ease",
                            cursor: "default"
                          }}>
                            {isPast && !isCurrent ? (
                              <CheckCircle2 size={14} style={{ color: "#ffffff" }} />
                            ) : (
                              <div style={{
                                width: "8px",
                                height: "8px",
                                borderRadius: "50%",
                                backgroundColor: stepColor
                              }}></div>
                            )}
                          </div>

                          {/* Step Label */}
                          <div style={{
                            marginTop: "8px",
                            fontSize: "0.6rem",
                            fontWeight: textWeight,
                            color: textColor,
                            textAlign: "center",
                            lineHeight: "1.2",
                            wordBreak: "break-word"
                          }}>
                            {isFailed ? "Failed" : s.label}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Two-Column Info Details */}
                <div style={{ display: "grid", gridTemplateColumns: "1.1fr 1fr", gap: "20px" }}>
                  {/* Left Column: Shipment specifications */}
                  <div className="table-card" style={{ padding: "16px", border: "1px solid var(--border)", borderRadius: "var(--radius-md)", display: "flex", flexDirection: "column", gap: "12px" }}>
                    <h4 style={{ fontSize: "0.8rem", fontWeight: "800", textTransform: "uppercase", color: "var(--text-muted)", margin: 0 }}>
                      Routing & Specifications
                    </h4>
                    <div style={{ fontSize: "0.75rem", display: "flex", flexDirection: "column", gap: "8px" }}>
                      <div><strong>Pickup Location:</strong> {selectedOrder.pickupAddressLine}</div>
                      <div><strong>Delivery Location:</strong> {selectedOrder.dropAddressLine}</div>
                      <div style={{ borderTop: "1px solid var(--border)", paddingTop: "8px", display: "flex", justifyContent: "space-between" }}>
                        <span>Billable Weight:</span>
                        <strong>{Number(selectedOrder.billableWeight).toFixed(2)} KG</strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span>Payment Method:</span>
                        <strong>{selectedOrder.paymentType}</strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span>Fulfillment Mode:</span>
                        <strong>{selectedOrder.orderType}</strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid var(--border)", paddingTop: "8px", color: "var(--primary)", fontWeight: "800" }}>
                        <span>Fulfillment Charge:</span>
                        <span>₹{Number(selectedOrder.totalAmount).toFixed(2)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Fleet agent & History logs */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                    {/* Delivery Partner */}
                    <div className="table-card" style={{ padding: "14px", border: "1px solid var(--border)", borderRadius: "var(--radius-md)" }}>
                      <h4 style={{ fontSize: "0.8rem", fontWeight: "800", textTransform: "uppercase", color: "var(--text-muted)", margin: "0 0 10px 0" }}>
                        Delivery Partner
                      </h4>
                      {selectedOrder.assignedAgent ? (
                        <div style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "0.75rem" }}>
                          <div style={{ width: "32px", height: "32px", borderRadius: "50%", backgroundColor: "var(--primary-light)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <User size={16} className="text-primary" />
                          </div>
                          <div>
                            <div style={{ fontWeight: "700" }}>{selectedOrder.assignedAgent.firstName} {selectedOrder.assignedAgent.lastName}</div>
                            <div style={{ color: "var(--text-muted)", fontSize: "0.7rem" }}>Phone: {selectedOrder.assignedAgent.phone}</div>
                          </div>
                        </div>
                      ) : (
                        <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", fontStyle: "italic" }}>No delivery partner assigned yet.</div>
                      )}
                    </div>

                    {/* Audit Logs */}
                    <div className="table-card" style={{ padding: "14px", border: "1px solid var(--border)", borderRadius: "var(--radius-md)" }}>
                      <h4 style={{ fontSize: "0.8rem", fontWeight: "800", textTransform: "uppercase", color: "var(--text-muted)", margin: "0 0 10px 0" }}>
                        Audit logs
                      </h4>
                      <div style={{ display: "flex", flexDirection: "column", gap: "10px", maxHeight: "140px", overflowY: "auto", paddingRight: "4px" }}>
                        {selectedOrder.trackingHistory && selectedOrder.trackingHistory.length > 0 ? (
                          [...selectedOrder.trackingHistory].reverse().map((log, idx) => (
                            <div key={idx} style={{ display: "flex", gap: "8px", fontSize: "0.65rem", borderBottom: idx === selectedOrder.trackingHistory.length - 1 ? "none" : "1px solid var(--border)", paddingBottom: "8px" }}>
                              <div style={{ minWidth: "100px", color: "var(--text-muted)" }}>
                                {new Date(log.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                              </div>
                              <div style={{ flex: 1 }}>
                                <div style={{ fontWeight: "700" }}>{log.status}</div>
                                <div style={{ color: "var(--text-muted)", fontSize: "0.6rem", marginTop: "1px" }}>{log.remarks}</div>
                              </div>
                            </div>
                          ))
                        ) : (
                          <div style={{ fontSize: "0.65rem", color: "var(--text-muted)" }}>No logs recorded.</div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button className="btn btn-secondary" onClick={() => setTrackingOpen(false)}>
                  Close Tracker
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Edit Order Price Modal */}
      {priceEditOpen && selectedOrder && (
        <div className="modal-backdrop" onClick={() => setPriceEditOpen(false)}>
          <form
            onSubmit={handleUpdateOrderPrice}
            className="modal-content"
            style={{ maxWidth: "460px" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <span className="modal-title">Edit Pricing • {selectedOrder.orderNumber}</span>
              <button
                type="button"
                className="btn btn-secondary btn-icon"
                onClick={() => setPriceEditOpen(false)}
              >
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div className="form-group row">
                <div>
                  <label className="form-label">Delivery Fee (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    className="form-input"
                    value={priceForm.deliveryCharge}
                    onChange={(e) => setPriceForm({ ...priceForm, deliveryCharge: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label">COD Surcharge (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="form-input"
                    value={priceForm.codCharge}
                    onChange={(e) => setPriceForm({ ...priceForm, codCharge: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ padding: "12px", borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-app)", border: "1px solid var(--border)", display: "flex", justifyContent: "space-between", marginBottom: "14px", fontSize: "0.85rem" }}>
                <span style={{ color: "var(--text-muted)", fontWeight: "600" }}>Updated Total Charge:</span>
                <strong style={{ color: "var(--primary)" }}>
                  ₹{(Number(priceForm.deliveryCharge || 0) + Number(priceForm.codCharge || 0)).toFixed(2)}
                </strong>
              </div>

              <div className="form-group">
                <label className="form-label">Price Adjustment Reason</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g., Traffic waiver, bulky crate handling adjustment"
                  value={priceForm.remarks}
                  onChange={(e) => setPriceForm({ ...priceForm, remarks: e.target.value })}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setPriceEditOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Save Updated Price
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
