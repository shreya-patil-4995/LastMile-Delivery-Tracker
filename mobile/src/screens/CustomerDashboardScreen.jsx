import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  RefreshControl,
  StyleSheet,
} from "react-native";
import { Calendar } from "lucide-react-native";
import { io } from "socket.io-client";
import {
  api,
  getSocketUrl,
  isTransientNetworkError,
  startForegroundPolling,
} from "../utils/api";
import TopHeader from "../components/TopHeader";
import SidebarDrawer from "../components/SidebarDrawer";
import DashboardTab from "../components/customer/DashboardTab";
import BookShipmentTab from "../components/customer/BookShipmentTab";
import TrackShipmentTab from "../components/customer/TrackShipmentTab";
import MyOrdersTab from "../components/customer/MyOrdersTab";
import DeliveryHistoryTab from "../components/customer/DeliveryHistoryTab";
import NotificationsTab from "../components/customer/NotificationsTab";
import ProfileTab from "../components/customer/ProfileTab";

export default function CustomerDashboardScreen({
  user,
  onLogout,
  darkMode,
  setDarkMode,
  theme,
}) {
  const [activeTab, setActiveTab] = useState("dashboard");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [orders, setOrders] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [profile, setProfile] = useState(null);
  const [geoapifyKey, setGeoapifyKey] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [liveAgentLocations, setLiveAgentLocations] = useState({});

  const fetchCustomerProfile = useCallback(async () => {
    try {
      const res = await api.getCustomerById(user.id);
      if (res?.success && res.data) {
        setProfile(res.data);
        return res.data;
      }
    } catch (e) {
      console.error("Failed to load profile:", e);
    }
    return null;
  }, [user?.id]);

  const loadCustomerData = useCallback(
    async (isPullRefresh = false) => {
      try {
        if (isPullRefresh) setRefreshing(true);

        const [ordersRes] = await Promise.all([
          api.getOrders({ customerId: user?.id, limit: 100 }),
          fetchCustomerProfile(),
        ]);

        if (ordersRes?.success && ordersRes.data?.orders) {
          const list = ordersRes.data.orders;
          setOrders(list);

          // Populate notifications trail from order tracking histories
          const recentSlice = list.slice(0, 15);
          const detailedList = await Promise.all(
            recentSlice.map((o) =>
              o.trackingHistory
                ? Promise.resolve(o)
                : api
                    .getOrderById(o.id)
                    .then((r) => (r.success ? r.data : o))
                    .catch(() => o)
            )
          );

          const logs = [];
          detailedList.forEach((o) => {
            if (o.trackingHistory && o.trackingHistory.length > 0) {
              o.trackingHistory.forEach((h) => {
                logs.push({
                  id: h.id,
                  orderNumber: o.orderNumber,
                  status: h.status,
                  remarks: h.remarks || "Status updated.",
                  createdAt: h.createdAt,
                });
              });
            }
          });
          logs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
          setNotifications(logs);
        }
      } catch (err) {
        if (!isTransientNetworkError(err)) {
          console.error("loadCustomerData error:", err);
        }
      } finally {
        setRefreshing(false);
      }
    },
    [user?.id, fetchCustomerProfile]
  );

  useEffect(() => {
    loadCustomerData();

    api
      .getConfig()
      .then((res) => {
        if (res.success && res.geoapifyApiKey) {
          setGeoapifyKey(res.geoapifyApiKey);
        }
      })
      .catch((err) => {
        if (!isTransientNetworkError(err)) {
          console.error("Error loading config:", err);
        }
      });

    const stopPolling = startForegroundPolling(() => loadCustomerData(), 30000);

    // Connect to centralized backend Socket.IO for live order updates
    let socket;
    try {
      socket = io(getSocketUrl(), {
        transports: ["websocket", "polling"],
      });
      socket.on("order:status", () => {
        loadCustomerData();
      });
      socket.on("order:created", () => {
        loadCustomerData();
      });
      socket.on("agent:location", (payload) => {
        if (payload?.agentId && payload.latitude != null && payload.longitude != null) {
          setLiveAgentLocations((prev) => ({
            ...prev,
            [payload.agentId]: {
              latitude: payload.latitude,
              longitude: payload.longitude,
              lastSeen: payload.lastSeen || new Date().toISOString(),
              isLiveGps: !!payload.isLiveGps,
            },
          }));
        }
      });
    } catch (e) {
      console.error("Socket connection failed:", e);
    }

    return () => {
      stopPolling();
      if (socket) socket.disconnect();
    };
  }, [loadCustomerData]);

  const customerOrders = orders.filter(
    (o) => Number(o.customerId) === Number(user.id)
  );
  const activeOrders = customerOrders.filter(
    (o) => !["DELIVERED", "FAILED", "CANCELLED"].includes(o.status)
  );
  const deliveredOrders = customerOrders.filter((o) => o.status === "DELIVERED");
  const pendingOrders = customerOrders.filter((o) =>
    ["PENDING", "ASSIGNED"].includes(o.status)
  );
  const cancelledOrders = customerOrders.filter((o) => o.status === "CANCELLED");

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good Morning";
    if (hour < 17) return "Good Afternoon";
    return "Good Evening";
  };

  const formattedDate = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });

  return (
    <View style={[styles.container, { backgroundColor: theme.bgApp }]}>
      <TopHeader
        onOpenMenu={() => setDrawerOpen(true)}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode(!darkMode)}
        user={user}
        profile={profile}
        theme={theme}
      />

      <SidebarDrawer
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          setSelectedOrderId(null);
        }}
        notificationsCount={notifications.length}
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
            onRefresh={() => loadCustomerData(true)}
            tintColor={theme.primary}
          />
        }
      >
        {/* Welcome Header */}
        <View style={[styles.welcomeHeader, { borderBottomColor: theme.border }]}>
          <Text style={[styles.greetingText, { color: theme.primary }]}>
            {getGreeting()}, {profile?.firstName || user?.firstName || "Customer"}
          </Text>
          <View style={styles.dateRow}>
            <Calendar size={13} color={theme.textMuted} />
            <Text style={[styles.dateText, { color: theme.textMuted }]}>
              {formattedDate}
            </Text>
          </View>
        </View>

        {activeTab === "dashboard" && !selectedOrderId && (
          <DashboardTab
            theme={theme}
            activeOrders={activeOrders}
            deliveredOrders={deliveredOrders}
            pendingOrders={pendingOrders}
            cancelledOrders={cancelledOrders}
            customerOrders={customerOrders}
            onNavigateTab={(tab) => {
              setActiveTab(tab);
              setSelectedOrderId(null);
            }}
            onSelectOrderDetails={(id) => {
              setSelectedOrderId(id);
              setActiveTab("orders");
            }}
            onSelectOrderTrack={(id) => {
              setSelectedOrderId(id);
              setActiveTab("track");
            }}
          />
        )}

        {activeTab === "book" && (
          <BookShipmentTab
            theme={theme}
            user={user}
            geoapifyKey={geoapifyKey}
            onOrderCreated={(newOrderId) => {
              setSelectedOrderId(newOrderId);
              setActiveTab("track");
              loadCustomerData();
            }}
          />
        )}

        {activeTab === "track" && (
          <TrackShipmentTab
            theme={theme}
            customerOrders={customerOrders}
            selectedOrderId={selectedOrderId}
            onSelectOrderId={setSelectedOrderId}
            liveAgentLocations={liveAgentLocations}
            geoapifyKey={geoapifyKey}
          />
        )}

        {activeTab === "orders" && (
          <MyOrdersTab
            theme={theme}
            customerOrders={customerOrders}
            selectedOrderId={selectedOrderId}
            onSelectOrderId={setSelectedOrderId}
            onTrackOrder={(id) => {
              setSelectedOrderId(id);
              setActiveTab("track");
            }}
          />
        )}

        {activeTab === "history" && (
          <DeliveryHistoryTab theme={theme} customerOrders={customerOrders} />
        )}

        {activeTab === "notifications" && (
          <NotificationsTab theme={theme} notifications={notifications} />
        )}

        {activeTab === "profile" && (
          <ProfileTab
            theme={theme}
            user={user}
            profile={profile}
            onProfileUpdated={fetchCustomerProfile}
          />
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  welcomeHeader: {
    borderBottomWidth: 1,
    paddingBottom: 14,
    marginBottom: 18,
  },
  greetingText: {
    fontSize: 20,
    fontWeight: "900",
    marginBottom: 4,
  },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  dateText: {
    fontSize: 12,
    fontWeight: "600",
  },
});
