import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  StyleSheet,
  Modal,
  Alert,
  ActivityIndicator,
} from "react-native";
import {
  Truck,
  FileText,
  User,
  Bell,
  Calendar,
  MapPin,
  Phone,
  Eye,
  Navigation,
  CheckSquare,
  Activity,
  Search,
  ChevronLeft,
  ChevronRight,
  Menu,
  Sun,
  Moon,
  ArrowLeft,
  Check,
  ChevronDown,
  LocateFixed,
} from "lucide-react-native";
import { io } from "socket.io-client";
import {
  api,
  getSocketUrl,
  isAuthOrTransientError,
  startForegroundPolling,
} from "../utils/api";
import { getCurrentGpsCoordinates, watchGpsPosition } from "../utils/location";
import SidebarDrawer from "../components/SidebarDrawer";
import StatusBadge from "../components/StatusBadge";
import LeafletMapView from "../components/LeafletMapView";
import AiEtaCard from "../components/AiEtaCard";
import FloatingDeliveryChat from "../components/FloatingDeliveryChat";

const FAILURE_REASONS = [
  "Customer Not Available",
  "Wrong Address",
  "Customer Refused Delivery",
  "Unable to Contact Customer",
  "Vehicle Breakdown",
  "Weather Issue",
  "Address Not Found",
  "Other (Remarks)",
];

function buildAgentRouteMapHtml(order, geoapifyKey, initialGps) {
  const pCoords = [
    Number.isFinite(Number(order.pickupLat)) ? Number(order.pickupLat) : 18.52,
    Number.isFinite(Number(order.pickupLng)) ? Number(order.pickupLng) : 73.85,
  ];
  const dCoords = [
    Number.isFinite(Number(order.dropLat)) ? Number(order.dropLat) : 18.53,
    Number.isFinite(Number(order.dropLng)) ? Number(order.dropLng) : 73.86,
  ];
  const agentCoords = initialGps
    ? [initialGps.latitude, initialGps.longitude]
    : [(pCoords[0] + dCoords[0]) / 2, (pCoords[1] + dCoords[1]) / 2];

  const tileUrl = geoapifyKey
    ? `https://maps.geoapify.com/v1/tile/positron/{z}/{x}/{y}.png?apiKey=${geoapifyKey}`
    : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

  const pickupText = (order.pickupAddressLine || "Pickup Hub").replace(/"/g, "&quot;");
  const dropText = (order.dropAddressLine || "Destination").replace(/"/g, "&quot;");

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
        <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
        <style>
          html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #f8fafc; }
          #map { filter: grayscale(100%) contrast(1.05) brightness(0.95); }
        </style>
      </head>
      <body>
        <div id="map"></div>
        <script>
          const pCoords = ${JSON.stringify(pCoords)};
          const dCoords = ${JSON.stringify(dCoords)};
          let currentAgentLoc = ${JSON.stringify(agentCoords)};
          const map = L.map("map", { zoomControl: true }).setView(currentAgentLoc, 13);
          L.tileLayer("${tileUrl}", { maxZoom: 19 }).addTo(map);

          const pickupIcon = L.divIcon({
            className: "",
            html: '<div style="background:#18181b;border:2px solid #fff;width:14px;height:14px;border-radius:50%;box-shadow:0 2px 4px rgba(0,0,0,0.3);"></div>',
            iconSize: [14, 14], iconAnchor: [7, 7]
          });
          const dropIcon = L.divIcon({
            className: "",
            html: '<div style="background:#10b981;border:2px solid #fff;width:14px;height:14px;border-radius:50%;box-shadow:0 2px 4px rgba(0,0,0,0.3);"></div>',
            iconSize: [14, 14], iconAnchor: [7, 7]
          });
          const agentIcon = L.divIcon({
            className: "",
            html: '<div style="background:#2563eb;border:2px solid #fff;width:18px;height:18px;border-radius:50%;box-shadow:0 2px 6px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;"><div style="width:6px;height:6px;background:#fff;border-radius:50%;"></div></div>',
            iconSize: [18, 18], iconAnchor: [9, 9]
          });

          L.marker(pCoords, { icon: pickupIcon }).addTo(map).bindPopup("<b>Pickup Address:</b><br/>${pickupText}");
          L.marker(dCoords, { icon: dropIcon }).addTo(map).bindPopup("<b>Destination:</b><br/>${dropText}");
          const agentMarker = L.marker(currentAgentLoc, { icon: agentIcon }).addTo(map).bindPopup("<b>Your Current GPS Location</b>");

          const routeLine = L.polyline([pCoords, currentAgentLoc, dCoords], {
            color: "#18181b", weight: 3, opacity: 0.8, dashArray: "6, 6"
          }).addTo(map);
          map.fitBounds(routeLine.getBounds(), { padding: [36, 36] });

          window.addEventListener("message", function (event) {
            try {
              const msg = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
              if (msg && msg.type === "agentGps" && msg.latitude != null && msg.longitude != null) {
                currentAgentLoc = [msg.latitude, msg.longitude];
                agentMarker.setLatLng(currentAgentLoc);
                routeLine.setLatLngs([pCoords, currentAgentLoc, dCoords]);
              }
            } catch (e) {}
          });
        </script>
      </body>
    </html>
  `;
}

export default function AgentDashboardScreen({
  user,
  onLogout,
  darkMode,
  setDarkMode,
  theme,
}) {
  const [profile, setProfile] = useState(null);
  const [orders, setOrders] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [geoapifyKey, setGeoapifyKey] = useState(
    process.env.EXPO_PUBLIC_GEOAPIFY_API_KEY || ""
  );

  const [activeTab, setActiveTab] = useState("deliveries"); // deliveries, history, profile, notifications
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const [remarks, setRemarks] = useState("");
  const [deliveredToName, setDeliveredToName] = useState("");
  const [submittingStatus, setSubmittingStatus] = useState(false);

  // Failure modal state
  const [failedModalOpen, setFailedModalOpen] = useState(false);
  const [failedReason, setFailedReason] = useState("Customer Not Available");
  const [failedRemarks, setFailedRemarks] = useState("");
  const [reasonPickerOpen, setReasonPickerOpen] = useState(false);

  // History filtering/pagination
  const [historySearch, setHistorySearch] = useState("");
  const [historyPage, setHistoryPage] = useState(1);
  const historyPerPage = 5;

  // Profile edit modal
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    vehicleNumber: "",
    licenseNumber: "",
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // Real-time device GPS state
  const [agentGps, setAgentGps] = useState(null);
  const [gpsStatus, setGpsStatus] = useState("idle"); // idle | active | denied
  const lastGpsPushRef = useRef(0);
  const selectedOrderIdRef = useRef(selectedOrderId);
  useEffect(() => {
    selectedOrderIdRef.current = selectedOrderId;
  }, [selectedOrderId]);

  const loadDashboardData = useCallback(async (isPull = false) => {
    if (isPull) setRefreshing(true);
    try {
      const [profileRes, ordersRes, notificationsRes] = await Promise.all([
        api.getAgentProfile(),
        api.getAgentOrders(),
        api.getAgentNotifications(),
      ]);

      if (profileRes.success) {
        setProfile(profileRes.data);
        setEditForm({
          firstName: profileRes.data.firstName || "",
          lastName: profileRes.data.lastName || "",
          phone: profileRes.data.phone || "",
          vehicleNumber: profileRes.data.agentProfile?.vehicleNumber || "",
          licenseNumber: profileRes.data.agentProfile?.licenseNumber || "",
        });
      }

      if (ordersRes.success) setOrders(ordersRes.data || []);
      if (notificationsRes.success) setNotifications(notificationsRes.data || []);
    } catch (err) {
      if (!isAuthOrTransientError(err)) {
        console.warn("Agent dashboard warning:", err?.message || err);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardData();
    api
      .getConfig()
      .then((res) => {
        if (res.success && res.geoapifyApiKey) {
          setGeoapifyKey(res.geoapifyApiKey);
        }
      })
      .catch(() => { });

    const stopPolling = startForegroundPolling(() => loadDashboardData(), 30000);
    let socket;
    try {
      socket = io(getSocketUrl(), { transports: ["websocket", "polling"] });
      socket.on("order:status", () => loadDashboardData());
      socket.on("order:assigned", () => loadDashboardData());
      socket.on("order:created", () => loadDashboardData());
    } catch (e) {
      console.error("Agent socket error:", e);
    }
    return () => {
      stopPolling();
      if (socket) socket.disconnect();
    };
  }, [loadDashboardData]);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good Morning";
    if (hour < 17) return "Good Afternoon";
    return "Good Evening";
  };

  const handleAvailabilityToggle = async () => {
    if (!profile?.agentProfile) return;
    const nextAvailability = !profile.agentProfile.availability;
    try {
      let coords = null;
      if (nextAvailability) {
        coords = await getCurrentGpsCoordinates().catch(() => null);
      }
      const res = await api.updateAgentAvailability(nextAvailability, coords);
      if (res.success) {
        setProfile((prev) => ({
          ...prev,
          agentProfile: {
            ...prev.agentProfile,
            availability: nextAvailability,
            location: res.data?.location || prev.agentProfile.location,
          },
        }));
      }
    } catch (err) {
      Alert.alert("Error", err.message || "Failed to update availability.");
    }
  };

  const handleProfileSubmit = async () => {
    if (
      !editForm.firstName.trim() ||
      !editForm.lastName.trim() ||
      !editForm.phone.trim() ||
      !editForm.vehicleNumber.trim() ||
      !editForm.licenseNumber.trim()
    ) {
      Alert.alert("Validation", "Please fill in all required fields.");
      return;
    }
    try {
      setSavingProfile(true);
      const res = await api.updateAgentProfile(editForm);
      if (res.success) {
        setProfile(res.data);
        setEditModalOpen(false);
      }
    } catch (err) {
      Alert.alert("Update Failed", err.message || "Failed to update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleStatusChange = async (orderId, nextStatus) => {
    setSubmittingStatus(true);
    try {
      const confirmation =
        nextStatus === "DELIVERED"
          ? {
              deliveredToName:
                deliveredToName.trim() || selectedOrder?.receiverName || "Recipient",
            }
          : {};
      const res = await api.updateAgentOrderStatus(orderId, nextStatus, remarks, confirmation);
      if (res.success) {
        setRemarks("");
        setDeliveredToName("");
        await loadDashboardData();
      }
    } catch (err) {
      Alert.alert("Error", err.message || "Failed to transition status.");
    } finally {
      setSubmittingStatus(false);
    }
  };

  const handleFailedStatusSubmit = async () => {
    if (!selectedOrder) return;
    if (failedReason === "Other (Remarks)" && !failedRemarks.trim()) {
      Alert.alert("Remarks Required", "Please describe why the delivery failed.");
      return;
    }
    setSubmittingStatus(true);
    try {
      const combinedRemarks = failedRemarks.trim()
        ? `[${failedReason}] ${failedRemarks.trim()}`
        : failedReason;

      const res = await api.updateAgentOrderStatus(
        selectedOrder.id,
        "FAILED",
        combinedRemarks
      );
      if (res.success) {
        setFailedModalOpen(false);
        setFailedRemarks("");
        await loadDashboardData();
      }
    } catch (err) {
      Alert.alert("Error", err.message || "Failed to mark delivery as failed.");
    } finally {
      setSubmittingStatus(false);
    }
  };

  const today = new Date().toDateString();
  const stats = {
    todayCount: orders.filter((o) => new Date(o.createdAt).toDateString() === today)
      .length,
    completed: orders.filter((o) => o.status === "DELIVERED").length,
    pending: orders.filter((o) =>
      ["ASSIGNED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"].includes(o.status)
    ).length,
    failed: orders.filter((o) => o.status === "FAILED").length,
  };

  const activeOrders = orders.filter((o) =>
    ["ASSIGNED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"].includes(o.status)
  );
  const selectedOrder = orders.find((o) => o.id === selectedOrderId);

  const getNextStatusOptions = (currentStatus) => {
    switch (currentStatus) {
      case "ASSIGNED":
        return { label: "Start Pickup", status: "PICKED_UP" };
      case "PICKED_UP":
        return { label: "In Transit", status: "IN_TRANSIT" };
      case "IN_TRANSIT":
        return { label: "Out For Delivery", status: "OUT_FOR_DELIVERY" };
      case "OUT_FOR_DELIVERY":
        return [
          { label: "Delivered", status: "DELIVERED", isSuccess: true },
          { label: "Failed Delivery", status: "FAILED", isSuccess: false },
        ];
      default:
        return null;
    }
  };

  const nextStatusOptions = selectedOrder
    ? getNextStatusOptions(selectedOrder.status)
    : null;

  const historyOrders = orders.filter((o) => {
    if (!["DELIVERED", "FAILED"].includes(o.status)) return false;
    if (historySearch.trim()) {
      const q = historySearch.toLowerCase();
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        (o.customer?.firstName || "").toLowerCase().includes(q) ||
        (o.customer?.lastName || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const totalHistoryPages = Math.ceil(historyOrders.length / historyPerPage);
  const paginatedHistory = historyOrders.slice(
    (historyPage - 1) * historyPerPage,
    historyPage * historyPerPage
  );

  const unreadNotifCount = notifications.filter((n) => !n.isRead).length;

  const navItems = [
    {
      key: "deliveries",
      label: "Assigned Deliveries",
      icon: Truck,
      badgeCount: activeOrders.length,
      badgeDanger: true,
    },
    { key: "history", label: "Delivery History", icon: FileText },
    { key: "profile", label: "My Profile", icon: User },
    {
      key: "notifications",
      label: "Notifications",
      icon: Bell,
      badgeCount: unreadNotifCount,
    },
  ];

  const startGpsTracking = useCallback(async () => {
    try {
      const firstFix = await getCurrentGpsCoordinates();
      setAgentGps(firstFix);
      setGpsStatus("active");
      lastGpsPushRef.current = Date.now();
      api
        .updateAgentLocation(
          firstFix.latitude,
          firstFix.longitude,
          selectedOrderIdRef.current
        )
        .catch(() => { });
    } catch (err) {
      console.warn("Initial GPS fix error:", err?.message || err);
      setGpsStatus("denied");
      return null;
    }

    try {
      return await watchGpsPosition(
        (coords) => {
          setAgentGps(coords);
          setGpsStatus("active");
          const now = Date.now();
          if (now - lastGpsPushRef.current >= 5000) {
            lastGpsPushRef.current = now;
            api
              .updateAgentLocation(
                coords.latitude,
                coords.longitude,
                selectedOrderIdRef.current
              )
              .catch(() => { });
          }
        },
        () => { }
      );
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    getCurrentGpsCoordinates()
      .then((firstFix) => {
        setAgentGps(firstFix);
        setGpsStatus("active");
        lastGpsPushRef.current = Date.now();
        return api.updateAgentLocation(
          firstFix.latitude,
          firstFix.longitude,
          selectedOrderIdRef.current
        );
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let sub = null;
    let cancelled = false;
    const shouldTrack = !!profile?.agentProfile?.availability || !!selectedOrderId;
    if (shouldTrack) {
      startGpsTracking().then((watcher) => {
        if (cancelled) {
          watcher?.remove();
        } else {
          sub = watcher;
        }
      });
    }
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [profile?.agentProfile?.availability, selectedOrderId, startGpsTracking]);

  const mapHtml = useMemo(() => {
    if (!selectedOrder) return "";
    return buildAgentRouteMapHtml(selectedOrder, geoapifyKey, agentGps);
  }, [selectedOrder?.id, selectedOrder?.pickupLat, selectedOrder?.pickupLng, selectedOrder?.dropLat, selectedOrder?.dropLng, geoapifyKey]);

  const liveMapMessage = useMemo(() => {
    if (!agentGps) return null;
    return {
      type: "agentGps",
      latitude: agentGps.latitude,
      longitude: agentGps.longitude,
      ts: Date.now(),
    };
  }, [agentGps?.latitude, agentGps?.longitude]);

  const isOnline = !!profile?.agentProfile?.availability;

  return (
    <View style={[styles.container, { backgroundColor: theme.bgApp }]}>
      {/* Top Header */}
      <View
        style={[
          styles.header,
          { backgroundColor: theme.bgCard, borderBottomColor: theme.border },
        ]}
      >
        <View style={styles.headerLeft}>
          <TouchableOpacity
            onPress={() => setDrawerOpen(true)}
            style={styles.menuBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Menu size={20} color={theme.textPrimary} />
          </TouchableOpacity>
          <Text style={[styles.brand, { color: theme.textPrimary }]} numberOfLines={1}>
            LastMile Delivery Tracker
          </Text>
        </View>

        <View style={styles.headerRight}>
          <TouchableOpacity
            onPress={() => setDarkMode(!darkMode)}
            style={styles.themeBtn}
          >
            {darkMode ? (
              <Sun size={18} color={theme.textPrimary} />
            ) : (
              <Moon size={18} color={theme.textPrimary} />
            )}
          </TouchableOpacity>

          <View style={styles.userBlock}>
            <View style={styles.userText}>
              <Text style={[styles.userName, { color: theme.textPrimary }]} numberOfLines={1}>
                {profile ? `${profile.firstName} ${profile.lastName}` : "Driver Agent"}
              </Text>
              <Text style={[styles.zoneSub, { color: theme.textMuted }]} numberOfLines={1}>
                Assigned Driver
              </Text>
            </View>
            <View
              style={[
                styles.avatar,
                { backgroundColor: theme.primaryLight, borderColor: theme.border },
              ]}
            >
              <User size={17} color={theme.primary} />
            </View>
          </View>
        </View>
      </View>

      <SidebarDrawer
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Agent"
        navItems={navItems}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          setSelectedOrderId(null);
        }}
        onLogout={onLogout}
        theme={theme}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadDashboardData(true)}
            tintColor={theme.primary}
          />
        }
      >
        {/* Welcome Header + Online/Offline Switch */}
        <View style={[styles.welcomeHeader, { borderBottomColor: theme.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.greetingText, { color: theme.primary }]}>
              {getGreeting()}, {profile ? profile.firstName : "Driver"}
            </Text>
            <View style={styles.metaRow}>
              <View style={styles.metaInline}>
                <Calendar size={12} color={theme.textMuted} />
                <Text style={[styles.metaText, { color: theme.textMuted }]}>
                  {new Date().toLocaleDateString(undefined, {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                  })}
                </Text>
              </View>
              <Text style={{ color: theme.textMuted }}>•</Text>
              <View style={styles.metaInline}>
                <MapPin size={12} color={theme.textMuted} />
                <Text style={[styles.metaText, { color: theme.textMuted }]}>
                  {profile?.agentProfile?.vehicleType || "Courier"} ({profile?.agentProfile?.vehicleNumber || "Active"})
                </Text>
              </View>
            </View>
          </View>

          <View
            style={[
              styles.availBox,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.availLabel, { color: theme.textSecondary }]}>
              STATUS: {isOnline ? "ONLINE" : "OFFLINE"}
            </Text>
            <TouchableOpacity
              onPress={handleAvailabilityToggle}
              activeOpacity={0.85}
              style={[
                styles.toggleTrack,
                { backgroundColor: isOnline ? theme.primary : theme.border },
              ]}
            >
              <View
                style={[
                  styles.toggleThumb,
                  {
                    backgroundColor: isOnline ? theme.textActiveItem : "#ffffff",
                    left: isOnline ? 23 : 3,
                  },
                ]}
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* SUMMARY STATS CARDS */}
        {activeTab === "deliveries" && !selectedOrderId && (
          <View style={styles.statsGrid}>
            <View
              style={[
                styles.statCard,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.statLabel, { color: theme.textMuted }]}>
                TODAY'S DELIVERIES
              </Text>
              <Text style={[styles.statValue, { color: theme.primary }]}>
                {stats.todayCount}
              </Text>
            </View>

            <View
              style={[
                styles.statCard,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.statLabel, { color: theme.success }]}>
                COMPLETED
              </Text>
              <Text style={[styles.statValue, { color: theme.success }]}>
                {stats.completed}
              </Text>
            </View>

            <View
              style={[
                styles.statCard,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.statLabel, { color: theme.primary }]}>
                PENDING
              </Text>
              <Text style={[styles.statValue, { color: theme.primary }]}>
                {stats.pending}
              </Text>
            </View>

            <View
              style={[
                styles.statCard,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.statLabel, { color: theme.danger }]}>
                FAILED
              </Text>
              <Text style={[styles.statValue, { color: theme.danger }]}>
                {stats.failed}
              </Text>
            </View>
          </View>
        )}

        {/* DELIVERIES TAB */}
        {activeTab === "deliveries" && !selectedOrderId && (
          <View style={{ gap: 14 }}>
            <Text style={[styles.sectionHeader, { color: theme.textSecondary }]}>
              ACTIVE CONSIGNMENTS ({activeOrders.length})
            </Text>

            {activeOrders.length === 0 ? (
              <View
                style={[
                  styles.emptyCard,
                  { backgroundColor: theme.bgCard, borderColor: theme.border },
                ]}
              >
                <CheckSquare size={36} color={theme.textMuted} />
                <Text style={[styles.emptyTitle, { color: theme.primary }]}>
                  All Caught Up!
                </Text>
                <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                  No active deliveries currently assigned to you.
                </Text>
              </View>
            ) : (
              <View style={{ gap: 14 }}>
                {activeOrders.map((o) => (
                  <View
                    key={o.id}
                    style={[
                      styles.card,
                      { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 10 },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={[styles.orderNum, { color: theme.primary }]}>
                        #{o.orderNumber}
                      </Text>
                      <StatusBadge status={o.status} theme={theme} />
                    </View>

                    <View style={{ gap: 5 }}>
                      <Text style={[styles.infoLine, { color: theme.textSecondary }]}>
                        <Text style={{ fontWeight: "700" }}>Recipient: </Text>
                        {o.customer?.firstName} {o.customer?.lastName}
                      </Text>
                      <Text style={[styles.infoLine, { color: theme.textSecondary }]}>
                        <Text style={{ fontWeight: "700" }}>Pickup Address: </Text>
                        {o.pickupAddressLine}
                      </Text>
                      <Text style={[styles.infoLine, { color: theme.textSecondary }]}>
                        <Text style={{ fontWeight: "700" }}>Drop Address: </Text>
                        {o.dropAddressLine}
                      </Text>
                      <Text style={[styles.infoLine, { color: theme.textSecondary }]}>
                        <Text style={{ fontWeight: "700" }}>Weight / Payment: </Text>
                        {o.billableWeight} kg | {o.paymentType}
                      </Text>
                    </View>

                    <View style={[styles.cardActions, { borderTopColor: theme.border }]}>
                      <TouchableOpacity
                        style={[
                          styles.btnSecondary,
                          { backgroundColor: theme.bgApp, borderColor: theme.border },
                        ]}
                        onPress={() => setSelectedOrderId(o.id)}
                      >
                        <Eye size={14} color={theme.textSecondary} />
                        <Text style={[styles.btnTextSec, { color: theme.textSecondary }]}>
                          View Details
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.btnPrimary, { backgroundColor: theme.primary }]}
                        onPress={() => setSelectedOrderId(o.id)}
                      >
                        <Navigation size={14} color={theme.textActiveItem} />
                        <Text style={[styles.btnTextPri, { color: theme.textActiveItem }]}>
                          Navigate
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {/* SELECTED ORDER DETAILS + LIVE GPS MAP */}
        {activeTab === "deliveries" && selectedOrder && (
          <View style={{ gap: 16 }}>
            <View style={styles.detailTopBar}>
              <TouchableOpacity
                style={[
                  styles.backBtn,
                  { backgroundColor: theme.bgApp, borderColor: theme.border },
                ]}
                onPress={() => setSelectedOrderId(null)}
              >
                <ArrowLeft size={14} color={theme.textSecondary} />
                <Text style={{ fontSize: 12, fontWeight: "600", color: theme.textSecondary }}>
                  Back to List
                </Text>
              </TouchableOpacity>
              <Text style={[styles.detailTitle, { color: theme.primary }]}>
                CONSIGNMENT #{selectedOrder.orderNumber}
              </Text>
            </View>

            {/* Specifications & Transition Card */}
            <View
              style={[
                styles.card,
                { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 14 },
              ]}
            >
              <View style={styles.row2}>
                <View style={styles.col2}>
                  <Text style={[styles.microLabel, { color: theme.textMuted }]}>
                    SENDER (PICKUP)
                  </Text>
                  <Text style={[styles.boldVal, { color: theme.primary }]}>
                    {selectedOrder.senderName || `${selectedOrder.customer?.firstName || ""} ${selectedOrder.customer?.lastName || ""}`.trim()}
                  </Text>
                  <View style={styles.phoneRow}>
                    <Phone size={12} color={theme.textSecondary} />
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      {selectedOrder.senderPhone || selectedOrder.customer?.phone || "N/A"}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 10, color: theme.textMuted }} numberOfLines={1}>
                    {selectedOrder.senderEmail || selectedOrder.customer?.email || "N/A"}
                  </Text>
                </View>

                <View style={styles.col2}>
                  <Text style={[styles.microLabel, { color: theme.textMuted }]}>
                    RECEIVER (DELIVERY)
                  </Text>
                  <Text style={[styles.boldVal, { color: theme.primary }]}>
                    {selectedOrder.receiverName || "Recipient"}
                  </Text>
                  <View style={styles.phoneRow}>
                    <Phone size={12} color={theme.textSecondary} />
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      {selectedOrder.receiverPhone || "N/A"}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 10, color: theme.textMuted }} numberOfLines={1}>
                    {selectedOrder.receiverEmail || "N/A"}
                  </Text>
                </View>
              </View>

              <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                Payment: <Text style={{ fontWeight: "700", color: theme.primary }}>{selectedOrder.paymentType}</Text> | COD: ₹{selectedOrder.codCharge} | {selectedOrder.billableWeight} kg
              </Text>

              <View style={[styles.dashedDivider, { borderTopColor: theme.border }]}>
                <View style={{ marginBottom: 10 }}>
                  <Text style={[styles.microLabel, { color: theme.textMuted }]}>
                    PICKUP LOCATION
                  </Text>
                  <Text style={[styles.boldVal, { color: theme.primary }]}>
                    {selectedOrder.senderAddress || selectedOrder.pickupAddressLine}
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    Pincode: {selectedOrder.pickupPincode}
                  </Text>
                </View>
                <View>
                  <Text style={[styles.microLabel, { color: theme.textMuted }]}>
                    DELIVERY DESTINATION
                  </Text>
                  <Text style={[styles.boldVal, { color: theme.primary }]}>
                    {selectedOrder.receiverAddress || selectedOrder.dropAddressLine}
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    Pincode: {selectedOrder.dropPincode}
                  </Text>
                </View>
                {selectedOrder.status === "DELIVERED" && !!selectedOrder.deliveredToName && (
                  <Text style={{ fontSize: 11, color: theme.status.DELIVERED.dot, fontWeight: "700", marginTop: 8 }}>
                    Confirmed Delivered To: {selectedOrder.deliveredToName}
                  </Text>
                )}
              </View>

              <View style={[styles.solidDivider, { borderTopColor: theme.border }]}>
                <Text
                  style={[
                    styles.microLabel,
                    { color: theme.textMuted, fontWeight: "800", marginBottom: 10 },
                  ]}
                >
                  NEXT OPERATION ACTION
                </Text>

                {nextStatusOptions ? (
                  <View style={{ gap: 10 }}>
                    {selectedOrder.status === "OUT_FOR_DELIVERY" && (
                      <View style={{ gap: 4 }}>
                        <Text style={{ fontSize: 10, fontWeight: "700", color: theme.textMuted }}>
                          CONFIRM RECIPIENT NAME (DELIVERY CONFIRMATION)
                        </Text>
                        <TextInput
                          style={[
                            styles.input,
                            {
                              backgroundColor: theme.bgCard,
                              borderColor: theme.border,
                              color: theme.textPrimary,
                            },
                          ]}
                          placeholder={selectedOrder.receiverName || "Recipient name"}
                          placeholderTextColor={theme.textMuted}
                          value={deliveredToName}
                          onChangeText={setDeliveredToName}
                        />
                      </View>
                    )}
                    <TextInput
                      style={[
                        styles.input,
                        {
                          backgroundColor: theme.bgCard,
                          borderColor: theme.border,
                          color: theme.textPrimary,
                        },
                      ]}
                      placeholder="Add transit status remarks (optional)..."
                      placeholderTextColor={theme.textMuted}
                      value={remarks}
                      onChangeText={setRemarks}
                    />

                    <View style={{ flexDirection: "row", gap: 10 }}>
                      {Array.isArray(nextStatusOptions) ? (
                        nextStatusOptions.map((opt) => (
                          <TouchableOpacity
                            key={opt.status}
                            disabled={submittingStatus}
                            onPress={() => {
                              if (opt.status === "FAILED") {
                                setFailedReason("Customer Not Available");
                                setFailedRemarks("");
                                setFailedModalOpen(true);
                              } else {
                                handleStatusChange(selectedOrder.id, opt.status);
                              }
                            }}
                            style={[
                              opt.isSuccess ? styles.btnPrimary : styles.btnSecondary,
                              {
                                flex: 1,
                                backgroundColor: opt.isSuccess ? theme.primary : theme.bgApp,
                                borderColor: theme.border,
                                opacity: submittingStatus ? 0.6 : 1,
                              },
                            ]}
                          >
                            <Text
                              style={
                                opt.isSuccess
                                  ? [styles.btnTextPri, { color: theme.textActiveItem }]
                                  : [styles.btnTextSec, { color: theme.textSecondary }]
                              }
                            >
                              {opt.label}
                            </Text>
                          </TouchableOpacity>
                        ))
                      ) : (
                        <TouchableOpacity
                          disabled={submittingStatus}
                          onPress={() =>
                            handleStatusChange(selectedOrder.id, nextStatusOptions.status)
                          }
                          style={[
                            styles.btnPrimary,
                            {
                              flex: 1,
                              backgroundColor: theme.primary,
                              opacity: submittingStatus ? 0.6 : 1,
                            },
                          ]}
                        >
                          {submittingStatus ? (
                            <ActivityIndicator size="small" color={theme.textActiveItem} />
                          ) : (
                            <Text style={[styles.btnTextPri, { color: theme.textActiveItem }]}>
                              {nextStatusOptions.label}
                            </Text>
                          )}
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ) : (
                  <Text style={{ fontSize: 12, color: theme.textMuted, fontStyle: "italic" }}>
                    This order is currently {selectedOrder.status}. No further transitions are available.
                  </Text>
                )}
              </View>
            </View>

            <AiEtaCard
              theme={theme}
              orderId={selectedOrder.id}
              status={selectedOrder.status}
              compact
              title="AI Delivery ETA Guidance"
            />

            {/* Live GPS Routing Map */}
            <View style={{ gap: 10 }}>
              <View
                style={[
                  styles.mapHeader,
                  {
                    backgroundColor: theme.bgCard,
                    borderColor: theme.border,
                    justifyContent: "space-between",
                  },
                ]}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Activity size={14} color={theme.primary} />
                  <Text style={[styles.mapHeaderText, { color: theme.textSecondary }]}>
                    LIVE GPS ROUTING MAP
                  </Text>
                </View>

                <TouchableOpacity
                  onPress={startGpsTracking}
                  style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
                >
                  <LocateFixed
                    size={13}
                    color={
                      gpsStatus === "active"
                        ? theme.status.DELIVERED.dot
                        : theme.status.PENDING.dot
                    }
                  />
                  <Text
                    style={{
                      fontSize: 10,
                      fontWeight: "800",
                      color:
                        gpsStatus === "active"
                          ? theme.status.DELIVERED.dot
                          : theme.status.PENDING.dot,
                    }}
                  >
                    {gpsStatus === "active" && agentGps
                      ? `GPS LIVE (${agentGps.latitude.toFixed(4)}, ${agentGps.longitude.toFixed(4)})`
                      : gpsStatus === "denied"
                        ? "ENABLE GPS"
                        : "LOCATING..."}
                  </Text>
                </TouchableOpacity>
              </View>

              <View
                style={[
                  styles.mapFrame,
                  { borderColor: theme.border, backgroundColor: theme.bgCard },
                ]}
              >
                <LeafletMapView
                  html={mapHtml}
                  height={320}
                  liveMessage={liveMapMessage}
                />
              </View>
            </View>

            {/* Consignment Journey Timeline */}
            <View
              style={[
                styles.card,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: theme.primary }]}>
                CONSIGNMENT JOURNEY TIMELINE
              </Text>
              <View style={{ gap: 12 }}>
                {selectedOrder.trackingHistory?.map((hist, idx) => (
                  <View key={hist.id} style={styles.timelineRow}>
                    <View style={styles.timelineDotCol}>
                      <View
                        style={[
                          styles.timelineDot,
                          {
                            backgroundColor:
                              idx === 0 ? theme.primary : theme.border,
                          },
                        ]}
                      />
                      {idx !== selectedOrder.trackingHistory.length - 1 && (
                        <View
                          style={[
                            styles.timelineLine,
                            { backgroundColor: theme.border },
                          ]}
                        />
                      )}
                    </View>
                    <View style={{ flex: 1, paddingBottom: 6 }}>
                      <View style={styles.rowBetween}>
                        <Text style={{ fontWeight: "700", fontSize: 12, color: theme.primary }}>
                          {hist.status}
                        </Text>
                        <Text style={{ fontSize: 10, color: theme.textMuted }}>
                          {new Date(hist.createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 2 }}>
                        {hist.remarks || "No remarks logged."}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          </View>
        )}

        {/* HISTORY TAB */}
        {activeTab === "history" && (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 14 },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: theme.primary, marginBottom: 0 }]}>
              COMPLETED DELIVERIES JOURNAL
            </Text>

            <View
              style={[
                styles.searchBox,
                { backgroundColor: theme.bgApp, borderColor: theme.border },
              ]}
            >
              <Search size={16} color={theme.textMuted} />
              <TextInput
                style={[styles.searchInput, { color: theme.textPrimary }]}
                placeholder="Search order or client..."
                placeholderTextColor={theme.textMuted}
                value={historySearch}
                onChangeText={(v) => {
                  setHistorySearch(v);
                  setHistoryPage(1);
                }}
              />
            </View>

            {paginatedHistory.length === 0 ? (
              <Text style={[styles.emptySub, { color: theme.textMuted, textAlign: "center", paddingVertical: 24 }]}>
                No archived logs matching search query.
              </Text>
            ) : (
              <View style={{ gap: 10 }}>
                {paginatedHistory.map((o) => (
                  <View
                    key={o.id}
                    style={[
                      styles.subCard,
                      { backgroundColor: theme.bgApp, borderColor: theme.border },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={[styles.orderNum, { color: theme.textPrimary }]}>
                        #{o.orderNumber}
                      </Text>
                      <StatusBadge status={o.status} theme={theme} />
                    </View>
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      {o.customer?.firstName} {o.customer?.lastName}
                    </Text>
                    <View style={styles.rowBetween}>
                      <Text style={{ fontSize: 11, color: theme.textMuted }}>
                        {new Date(o.updatedAt).toLocaleDateString()}
                      </Text>
                      <Text style={{ fontSize: 13, fontWeight: "800", color: theme.textPrimary }}>
                        ₹{o.totalAmount}
                      </Text>
                    </View>
                  </View>
                ))}

                {totalHistoryPages > 1 && (
                  <View style={styles.pagination}>
                    <TouchableOpacity
                      disabled={historyPage === 1}
                      onPress={() => setHistoryPage((p) => Math.max(p - 1, 1))}
                      style={[
                        styles.pageBtn,
                        {
                          backgroundColor: theme.bgApp,
                          borderColor: theme.border,
                          opacity: historyPage === 1 ? 0.5 : 1,
                        },
                      ]}
                    >
                      <ChevronLeft size={16} color={theme.textSecondary} />
                    </TouchableOpacity>
                    <Text style={{ fontSize: 12, fontWeight: "700", color: theme.textPrimary }}>
                      Page {historyPage} of {totalHistoryPages}
                    </Text>
                    <TouchableOpacity
                      disabled={historyPage === totalHistoryPages}
                      onPress={() =>
                        setHistoryPage((p) => Math.min(p + 1, totalHistoryPages))
                      }
                      style={[
                        styles.pageBtn,
                        {
                          backgroundColor: theme.bgApp,
                          borderColor: theme.border,
                          opacity: historyPage === totalHistoryPages ? 0.5 : 1,
                        },
                      ]}
                    >
                      <ChevronRight size={16} color={theme.textSecondary} />
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}
          </View>
        )}

        {/* NOTIFICATIONS TAB */}
        {activeTab === "notifications" && (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 14 },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: theme.primary, marginBottom: 0 }]}>
              DRIVER ALERTS ARCHIVE
            </Text>

            {notifications.length === 0 ? (
              <Text style={[styles.emptySub, { color: theme.textMuted, textAlign: "center", paddingVertical: 24 }]}>
                No dispatcher warnings or updates logged.
              </Text>
            ) : (
              <View style={{ gap: 10 }}>
                {notifications.map((n) => (
                  <View
                    key={n.id}
                    style={[
                      styles.notifRow,
                      { backgroundColor: theme.bgApp, borderColor: theme.border },
                    ]}
                  >
                    <View
                      style={[
                        styles.notifIcon,
                        { backgroundColor: theme.primaryLight },
                      ]}
                    >
                      <Bell size={14} color={theme.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 12, fontWeight: "600", color: theme.textPrimary }}>
                        {n.message}
                      </Text>
                      <Text style={{ fontSize: 10, color: theme.textMuted, marginTop: 4 }}>
                        {new Date(n.createdAt).toLocaleDateString()} at{" "}
                        {new Date(n.createdAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {/* PROFILE TAB */}
        {activeTab === "profile" && profile && (
          <View style={{ gap: 18 }}>
            <View
              style={[
                styles.card,
                { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 16 },
              ]}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                <View
                  style={[
                    styles.bigAvatar,
                    { backgroundColor: theme.primaryLight, borderColor: theme.border },
                  ]}
                >
                  <User size={30} color={theme.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 17, fontWeight: "900", color: theme.primary }}>
                    {profile.firstName} {profile.lastName}
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textMuted, marginTop: 2 }}>
                    Registered Delivery Agent • ID: DRV-{profile.id}
                  </Text>
                </View>
              </View>

              <View style={[styles.profileGrid, { borderTopColor: theme.border }]}>
                <ProfileField label="EMAIL ADDRESS" value={profile.email} theme={theme} />
                <ProfileField label="CONTACT PHONE" value={profile.phone} theme={theme} />
                <ProfileField
                  label="VEHICLE NUMBER"
                  value={profile.agentProfile?.vehicleNumber}
                  theme={theme}
                />
                <ProfileField
                  label="VEHICLE SEGMENT"
                  value={profile.agentProfile?.vehicleType}
                  theme={theme}
                />
                <ProfileField
                  label="DRIVING LICENSE"
                  value={profile.agentProfile?.licenseNumber}
                  theme={theme}
                />
                <ProfileField
                  label="AVAILABILITY"
                  value={profile.agentProfile?.availability ? "Online" : "Offline"}
                  theme={theme}
                />
              </View>

              <View style={[styles.solidDivider, { borderTopColor: theme.border }]}>
                <TouchableOpacity
                  style={[styles.btnPrimary, { backgroundColor: theme.primary }]}
                  onPress={() => setEditModalOpen(true)}
                >
                  <Text style={[styles.btnTextPri, { color: theme.textActiveItem }]}>
                    Edit Profile Details
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <View
              style={[
                styles.card,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: theme.primary }]}>
                DRIVER COMPLIANCE GUIDELINES
              </Text>
              <View style={{ gap: 8 }}>
                {[
                  "Always verify recipient name and COD amounts before status confirmation.",
                  "In case of delivery failure, log descriptive remarks on the status override sheet.",
                  "Maintain status toggles. Switch state to offline when not actively picking up consignments.",
                  "Obey all speed rules and local zoning regulations during transit.",
                ].map((line, i) => (
                  <Text key={i} style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 18 }}>
                    • {line}
                  </Text>
                ))}
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Edit Profile Modal */}
      <Modal
        visible={editModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setEditModalOpen(false)}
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
                Edit Profile Details
              </Text>
              <TouchableOpacity onPress={() => setEditModalOpen(false)}>
                <Text style={{ fontSize: 16, color: theme.textMuted }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ padding: 18, gap: 12 }}>
              <View style={styles.row2}>
                <View style={styles.col2}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>First Name *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.bgApp,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      },
                    ]}
                    value={editForm.firstName}
                    onChangeText={(v) => setEditForm({ ...editForm, firstName: v })}
                  />
                </View>
                <View style={styles.col2}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Last Name *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.bgApp,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      },
                    ]}
                    value={editForm.lastName}
                    onChangeText={(v) => setEditForm({ ...editForm, lastName: v })}
                  />
                </View>
              </View>

              <View>
                <Text style={[styles.label, { color: theme.textSecondary }]}>Phone Number *</Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.bgApp,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                    },
                  ]}
                  keyboardType="phone-pad"
                  value={editForm.phone}
                  onChangeText={(v) => setEditForm({ ...editForm, phone: v })}
                />
              </View>

              <View>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  Vehicle Registration Number *
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.bgApp,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                    },
                  ]}
                  value={editForm.vehicleNumber}
                  onChangeText={(v) => setEditForm({ ...editForm, vehicleNumber: v })}
                />
              </View>

              <View>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  Driver License Number *
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.bgApp,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                    },
                  ]}
                  value={editForm.licenseNumber}
                  onChangeText={(v) => setEditForm({ ...editForm, licenseNumber: v })}
                />
              </View>
            </ScrollView>

            <View style={[styles.modalFooter, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                style={[
                  styles.btnSecondary,
                  { backgroundColor: theme.bgApp, borderColor: theme.border, flex: 1 },
                ]}
                onPress={() => setEditModalOpen(false)}
              >
                <Text style={[styles.btnTextSec, { color: theme.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btnPrimary, { backgroundColor: theme.primary, flex: 1 }]}
                onPress={handleProfileSubmit}
                disabled={savingProfile}
              >
                {savingProfile ? (
                  <ActivityIndicator size="small" color={theme.textActiveItem} />
                ) : (
                  <Text style={[styles.btnTextPri, { color: theme.textActiveItem }]}>
                    Save Changes
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Mark as Failed Modal */}
      <Modal
        visible={failedModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setFailedModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.danger }]}>
                Mark Delivery as Failed
              </Text>
              <TouchableOpacity onPress={() => setFailedModalOpen(false)}>
                <Text style={{ fontSize: 16, color: theme.textMuted }}>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={{ padding: 18, gap: 14 }}>
              <View>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  Select Failure Reason *
                </Text>
                <TouchableOpacity
                  style={[
                    styles.selectBtn,
                    { backgroundColor: theme.bgApp, borderColor: theme.border },
                  ]}
                  onPress={() => setReasonPickerOpen(true)}
                >
                  <Text style={{ fontSize: 13, color: theme.textPrimary }}>{failedReason}</Text>
                  <ChevronDown size={15} color={theme.textMuted} />
                </TouchableOpacity>
              </View>

              <View>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  Additional Remarks
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.bgApp,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                      minHeight: 84,
                      textAlignVertical: "top",
                    },
                  ]}
                  multiline
                  placeholder="Enter details about why delivery failed..."
                  placeholderTextColor={theme.textMuted}
                  value={failedRemarks}
                  onChangeText={setFailedRemarks}
                />
              </View>
            </View>

            <View style={[styles.modalFooter, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                style={[
                  styles.btnSecondary,
                  { backgroundColor: theme.bgApp, borderColor: theme.border, flex: 1 },
                ]}
                onPress={() => setFailedModalOpen(false)}
              >
                <Text style={[styles.btnTextSec, { color: theme.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.btnPrimary,
                  {
                    backgroundColor: theme.danger,
                    flex: 1,
                    opacity: submittingStatus ? 0.6 : 1,
                  },
                ]}
                onPress={handleFailedStatusSubmit}
                disabled={submittingStatus}
              >
                <Text style={[styles.btnTextPri, { color: "#ffffff" }]}>
                  {submittingStatus ? "Submitting..." : "Confirm Failure"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Failure Reason Picker Modal */}
      <Modal
        visible={reasonPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setReasonPickerOpen(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setReasonPickerOpen(false)}
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border, maxHeight: 420 },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                Select Failure Reason
              </Text>
            </View>
            <ScrollView>
              {FAILURE_REASONS.map((r) => {
                const selected = failedReason === r;
                return (
                  <TouchableOpacity
                    key={r}
                    style={[
                      styles.pickerOption,
                      { borderBottomColor: theme.border },
                      selected && { backgroundColor: theme.primaryLight },
                    ]}
                    onPress={() => {
                      setFailedReason(r);
                      setReasonPickerOpen(false);
                    }}
                  >
                    <Text
                      style={{
                        color: theme.textPrimary,
                        fontWeight: selected ? "700" : "500",
                        fontSize: 13,
                      }}
                    >
                      {r}
                    </Text>
                    {selected && <Check size={16} color={theme.primary} />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>

      <FloatingDeliveryChat
        theme={theme}
        orders={orders}
        selectedOrderId={selectedOrderId}
        viewerRole="AGENT"
        user={user}
      />
    </View>
  );
}

function ProfileField({ label, value, theme }) {
  return (
    <View style={{ width: "47%", marginBottom: 12 }}>
      <Text style={{ fontSize: 10, fontWeight: "700", color: theme.textMuted }}>{label}</Text>
      <Text style={{ fontSize: 12, fontWeight: "700", color: theme.primary, marginTop: 2 }}>
        {value || "N/A"}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    height: 60,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flexShrink: 1,
  },
  menuBtn: { padding: 4 },
  brand: { fontSize: 15, fontWeight: "700", letterSpacing: -0.3 },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 10 },
  themeBtn: {
    width: 34,
    height: 34,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  userBlock: { flexDirection: "row", alignItems: "center", gap: 8 },
  userText: { alignItems: "flex-end", maxWidth: 110 },
  userName: { fontSize: 12, fontWeight: "700" },
  zoneSub: { fontSize: 10, fontWeight: "600" },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 40 },
  welcomeHeader: {
    borderBottomWidth: 1,
    paddingBottom: 14,
    marginBottom: 18,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
  },
  greetingText: { fontSize: 20, fontWeight: "900", marginBottom: 4 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  metaInline: { flexDirection: "row", alignItems: "center", gap: 4 },
  metaText: { fontSize: 11, fontWeight: "600" },
  availBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 6,
    borderWidth: 1,
  },
  availLabel: { fontSize: 11, fontWeight: "800" },
  toggleTrack: {
    width: 42,
    height: 22,
    borderRadius: 11,
    position: "relative",
    justifyContent: "center",
  },
  toggleThumb: {
    width: 16,
    height: 16,
    borderRadius: 8,
    position: "absolute",
    top: 3,
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 18,
  },
  statCard: {
    width: "48%",
    flexGrow: 1,
    padding: 14,
    borderRadius: 6,
    borderWidth: 1,
  },
  statLabel: { fontSize: 10, fontWeight: "800", marginBottom: 4 },
  statValue: { fontSize: 22, fontWeight: "900" },
  sectionHeader: { fontSize: 13, fontWeight: "800" },
  sectionTitle: { fontSize: 13, fontWeight: "800", marginBottom: 12 },
  emptyCard: {
    padding: 36,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: "dashed",
    alignItems: "center",
    gap: 6,
  },
  emptyTitle: { fontSize: 14, fontWeight: "700" },
  emptySub: { fontSize: 12 },
  card: { padding: 16, borderRadius: 6, borderWidth: 1 },
  subCard: { padding: 14, borderRadius: 4, borderWidth: 1, gap: 6 },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  orderNum: { fontSize: 13, fontWeight: "800" },
  infoLine: { fontSize: 12, lineHeight: 17 },
  cardActions: {
    flexDirection: "row",
    gap: 10,
    borderTopWidth: 1,
    paddingTop: 12,
    marginTop: 4,
  },
  btnPrimary: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 4,
  },
  btnSecondary: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 4,
    borderWidth: 1,
  },
  btnTextPri: { fontSize: 12, fontWeight: "700" },
  btnTextSec: { fontSize: 12, fontWeight: "600" },
  detailTopBar: { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" },
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
    borderWidth: 1,
  },
  detailTitle: { fontSize: 14, fontWeight: "800" },
  row2: { flexDirection: "row", gap: 12 },
  col2: { flex: 1 },
  microLabel: { fontSize: 10, fontWeight: "700", marginBottom: 2 },
  boldVal: { fontSize: 13, fontWeight: "700" },
  phoneRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3 },
  dashedDivider: { borderTopWidth: 1, borderStyle: "dashed", paddingTop: 12 },
  solidDivider: { borderTopWidth: 1, paddingTop: 12 },
  input: {
    width: "100%",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 4,
    borderWidth: 1,
    fontSize: 13,
  },
  label: { fontSize: 12, fontWeight: "700", marginBottom: 6 },
  mapHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 4,
    borderWidth: 1,
  },
  mapHeaderText: { fontSize: 11, fontWeight: "800" },
  mapFrame: { borderRadius: 6, borderWidth: 1, overflow: "hidden" },
  timelineRow: { flexDirection: "row", gap: 10 },
  timelineDotCol: { alignItems: "center", width: 16 },
  timelineDot: { width: 12, height: 12, borderRadius: 6, marginTop: 3 },
  timelineLine: { width: 2, flex: 1, marginTop: 2 },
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
  pagination: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 10,
    marginTop: 4,
  },
  pageBtn: {
    padding: 8,
    borderRadius: 4,
    borderWidth: 1,
  },
  notifRow: {
    flexDirection: "row",
    gap: 12,
    padding: 12,
    borderRadius: 4,
    borderWidth: 1,
    alignItems: "center",
  },
  notifIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  bigAvatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  profileGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    borderTopWidth: 1,
    paddingTop: 14,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 18,
  },
  modalCard: {
    width: "100%",
    maxWidth: 440,
    borderRadius: 6,
    borderWidth: 1,
    overflow: "hidden",
  },
  modalHeader: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  modalTitle: { fontSize: 15, fontWeight: "800" },
  modalFooter: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 10,
  },
  selectBtn: {
    height: 42,
    paddingHorizontal: 12,
    borderRadius: 4,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  pickerOption: {
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
});
