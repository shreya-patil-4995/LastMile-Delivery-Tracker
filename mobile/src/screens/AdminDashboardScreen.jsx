import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  Modal,
  StyleSheet,
} from "react-native";
import {
  LayoutDashboard,
  Package,
  Users,
  Truck,
  MapPin,
  DollarSign,
  CircleDollarSign,
  AlertTriangle,
  Bell,
  Settings,
  Menu,
  Sun,
  Moon,
  User,
  LogOut,
  Sparkles,
  Bot,
} from "lucide-react-native";
import { io } from "socket.io-client";
import {
  api,
  getSocketUrl,
  isAuthOrTransientError,
  startForegroundPolling,
} from "../utils/api";
import SidebarDrawer from "../components/SidebarDrawer";
import AdminDashboardHome from "../components/admin/AdminDashboardHome";
import AdminOrdersModule from "../components/admin/AdminOrdersModule";
import AdminCustomersModule from "../components/admin/AdminCustomersModule";
import AdminAgentsModule from "../components/admin/AdminAgentsModule";
import AdminLiveMapModule from "../components/admin/AdminLiveMapModule";
import AdminRatesModule from "../components/admin/AdminRatesModule";
import AdminCODModule from "../components/admin/AdminCODModule";
import AdminFailedModule from "../components/admin/AdminFailedModule";
import AdminNotificationsModule from "../components/admin/AdminNotificationsModule";
import AdminSettingsModule from "../components/admin/AdminSettingsModule";
import AdminAiAgentModule from "../components/admin/AdminAiAgentModule";

const ADMIN_NAV_ITEMS = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "ai-agent", label: "AI Logistics Agent", icon: Bot },
  { key: "orders", label: "Orders", icon: Package },
  { key: "customers", label: "Customers", icon: Users },
  { key: "agents", label: "Delivery Agents", icon: Truck },
  { key: "live-map", label: "Live Map", icon: MapPin },
  { key: "rates", label: "Automated Pricing", icon: Sparkles },
  { key: "cod", label: "COD Charges", icon: CircleDollarSign },
  { key: "failed", label: "Failed Deliveries", icon: AlertTriangle },
  { key: "notifications", label: "Notifications", icon: Bell },
  { key: "settings", label: "Settings", icon: Settings },
];

export default function AdminDashboardScreen({
  user,
  onUpdateUser,
  onLogout,
  darkMode,
  setDarkMode,
  theme,
}) {
  const [activeModule, setActiveModule] = useState("dashboard");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Header dropdown modals
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);

  // Cross-module creation triggers
  const [createOrderOpen, setCreateOrderOpen] = useState(false);
  const [prefilledCustomerId, setPrefilledCustomerId] = useState("");
  const [createAgentTrigger, setCreateAgentTrigger] = useState(false);
  const [createRateTrigger, setCreateRateTrigger] = useState(false);

  const loadGlobalAlerts = useCallback(async () => {
    try {
      const [ordersRes, customersRes] = await Promise.all([
        api.getOrders({ limit: 50, includeTracking: 1 }),
        api.getCustomers(),
      ]);

      const alerts = [];
      if (ordersRes.success) {
        ordersRes.data.orders.forEach((o) => {
          alerts.push({
            id: `order-booked-${o.id}`,
            message: `New consignment booked: #${o.orderNumber} for ₹${Number(
              o.totalAmount
            ).toFixed(2)}.`,
            isRead: false,
            createdAt: new Date(o.createdAt),
          });
          if (o.status === "DELIVERED") {
            alerts.push({
              id: `order-delivered-${o.id}`,
              message: `Consignment #${o.orderNumber} has been successfully delivered.`,
              isRead: false,
              createdAt: new Date(o.updatedAt),
            });
          }
        });
      }
      if (customersRes.success) {
        customersRes.data.forEach((c) => {
          alerts.push({
            id: `customer-added-${c.id}`,
            message: `New customer registered: ${c.firstName} ${c.lastName} (${c.email}).`,
            isRead: false,
            createdAt: new Date(c.createdAt),
          });
        });
      }

      alerts.sort((a, b) => b.createdAt - a.createdAt);
      setNotifications(alerts.slice(0, 10));
    } catch (err) {
      if (!isAuthOrTransientError(err)) {
        console.warn("Global alerts warning:", err?.message || err);
      }
    }
  }, []);

  useEffect(() => {
    loadGlobalAlerts();
    const stopPolling = startForegroundPolling(loadGlobalAlerts, 30000);

    let socket;
    try {
      socket = io(getSocketUrl(), { transports: ["websocket", "polling"] });
      socket.on("order:status", () => {
        loadGlobalAlerts();
        setRefreshTrigger((v) => v + 1);
      });
      socket.on("order:assigned", () => {
        loadGlobalAlerts();
        setRefreshTrigger((v) => v + 1);
      });
      socket.on("order:created", () => {
        loadGlobalAlerts();
        setRefreshTrigger((v) => v + 1);
      });
    } catch (e) {
      console.error("Admin socket error:", e);
    }

    return () => {
      stopPolling();
      if (socket) socket.disconnect();
    };
  }, [loadGlobalAlerts]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadGlobalAlerts();
    setRefreshTrigger((v) => v + 1);
    setRefreshing(false);
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const openCreateOrderOnBehalf = (customerId) => {
    setPrefilledCustomerId(String(customerId));
    setCreateOrderOpen(true);
    setActiveModule("orders");
  };

  const renderModule = () => {
    switch (activeModule) {
      case "dashboard":
        return (
          <AdminDashboardHome
            theme={theme}
            setActiveModule={setActiveModule}
            refreshTrigger={refreshTrigger}
            onCreateOrder={() => {
              setPrefilledCustomerId("");
              setCreateOrderOpen(true);
              setActiveModule("orders");
            }}
            onAddAgent={() => {
              setCreateAgentTrigger(true);
              setActiveModule("agents");
            }}
            onLiveMap={() => setActiveModule("live-map")}
            onAddRate={() => {
              setCreateRateTrigger(true);
              setActiveModule("rates");
            }}
            onViewFailed={() => setActiveModule("failed")}
          />
        );
      case "ai-agent":
        return <AdminAiAgentModule theme={theme} />;
      case "orders":
        return (
          <AdminOrdersModule
            theme={theme}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            createFormOpen={createOrderOpen}
            setCreateFormOpen={setCreateOrderOpen}
            prefilledCustomerId={prefilledCustomerId}
          />
        );
      case "customers":
        return (
          <AdminCustomersModule
            theme={theme}
            onOpenCreateOrderOnBehalf={openCreateOrderOnBehalf}
          />
        );
      case "agents":
        return (
          <AdminAgentsModule
            theme={theme}
            openCreateTrigger={createAgentTrigger}
            onResetCreateTrigger={() => setCreateAgentTrigger(false)}
          />
        );
      case "live-map":
        return <AdminLiveMapModule theme={theme} />;
      case "rates":
        return (
          <AdminRatesModule
            theme={theme}
            openCreateTrigger={createRateTrigger}
            onResetCreateTrigger={() => setCreateRateTrigger(false)}
          />
        );
      case "cod":
        return <AdminCODModule theme={theme} />;
      case "failed":
        return <AdminFailedModule theme={theme} />;
      case "notifications":
        return <AdminNotificationsModule theme={theme} />;
      case "settings":
        return (
          <AdminSettingsModule
            theme={theme}
            user={user}
            onUpdateUser={onUpdateUser}
          />
        );
      default:
        return null;
    }
  };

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
            style={styles.iconBtn}
          >
            {darkMode ? (
              <Sun size={18} color={theme.textPrimary} />
            ) : (
              <Moon size={18} color={theme.textPrimary} />
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setNotificationsOpen(true)}
            style={styles.iconBtn}
          >
            <Bell size={18} color={theme.textPrimary} />
            {unreadCount > 0 && (
              <View
                style={[
                  styles.notifBadge,
                  {
                    backgroundColor: theme.status.FAILED.dot,
                    borderColor: theme.bgCard,
                  },
                ]}
              >
                <Text style={styles.notifBadgeText}>{unreadCount}</Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setProfileMenuOpen(true)}
            style={[
              styles.avatarBtn,
              { backgroundColor: theme.primaryLight },
            ]}
          >
            <Text style={{ fontWeight: "700", fontSize: 13, color: theme.textPrimary }}>
              {user?.firstName ? user.firstName[0].toUpperCase() : "A"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <SidebarDrawer
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Admin"
        navItems={ADMIN_NAV_ITEMS}
        activeTab={activeModule}
        onSelectTab={(key) => setActiveModule(key)}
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
            onRefresh={handleRefresh}
            tintColor={theme.primary}
          />
        }
      >
        {renderModule()}
      </ScrollView>

      {/* Notifications Bell Modal */}
      <Modal
        visible={notificationsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setNotificationsOpen(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setNotificationsOpen(false)}
        >
          <View
            style={[
              styles.dropdownCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <View style={[styles.dropdownHeader, { borderBottomColor: theme.border }]}>
              <Text style={{ fontSize: 14, fontWeight: "700", color: theme.textPrimary }}>
                Notifications
              </Text>
              {unreadCount > 0 && (
                <TouchableOpacity onPress={markAllRead}>
                  <Text style={{ fontSize: 12, fontWeight: "600", color: theme.primary }}>
                    Mark read
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <ScrollView style={{ maxHeight: 280 }} contentContainerStyle={{ gap: 8, paddingVertical: 8 }}>
              {notifications.length === 0 ? (
                <Text style={{ textAlign: "center", color: theme.textMuted, paddingVertical: 16, fontSize: 12 }}>
                  No new alerts
                </Text>
              ) : (
                notifications.map((n) => (
                  <View
                    key={n.id}
                    style={{
                      padding: 8,
                      borderRadius: 4,
                      backgroundColor: n.isRead ? "transparent" : theme.primaryLight,
                      borderBottomWidth: 1,
                      borderBottomColor: theme.border,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        color: theme.textPrimary,
                        fontWeight: n.isRead ? "400" : "600",
                      }}
                    >
                      {n.message}
                    </Text>
                    <Text style={{ fontSize: 10, color: theme.textMuted, marginTop: 3 }}>
                      {new Date(n.createdAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </Text>
                  </View>
                ))
              )}
            </ScrollView>

            <TouchableOpacity
              style={[
                styles.viewAllBtn,
                { backgroundColor: theme.bgApp, borderColor: theme.border },
              ]}
              onPress={() => {
                setActiveModule("notifications");
                setNotificationsOpen(false);
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: theme.textSecondary }}>
                View all notifications
              </Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Profile Menu Modal */}
      <Modal
        visible={profileMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setProfileMenuOpen(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setProfileMenuOpen(false)}
        >
          <View
            style={[
              styles.profileCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <TouchableOpacity
              style={styles.profileItem}
              onPress={() => {
                setActiveModule("settings");
                setProfileMenuOpen(false);
              }}
            >
              <User size={15} color={theme.textSecondary} />
              <Text style={{ fontSize: 13, color: theme.textSecondary }}>My Profile</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.profileItem}
              onPress={() => {
                setActiveModule("settings");
                setProfileMenuOpen(false);
              }}
            >
              <Settings size={15} color={theme.textSecondary} />
              <Text style={{ fontSize: 13, color: theme.textSecondary }}>
                System Settings
              </Text>
            </TouchableOpacity>
            <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 4 }} />
            <TouchableOpacity
              style={styles.profileItem}
              onPress={() => {
                setProfileMenuOpen(false);
                onLogout();
              }}
            >
              <LogOut size={15} color={theme.status.FAILED.dot} />
              <Text style={{ fontSize: 13, color: theme.status.FAILED.dot, fontWeight: "600" }}>
                Log out
              </Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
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
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  notifBadge: {
    position: "absolute",
    top: -2,
    right: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  notifBadgeText: { color: "#ffffff", fontSize: 9, fontWeight: "800" },
  avatarBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 40 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.4)",
    justifyContent: "flex-start",
    alignItems: "flex-end",
    paddingTop: 64,
    paddingRight: 16,
    paddingLeft: 16,
  },
  dropdownCard: {
    width: "100%",
    maxWidth: 320,
    borderRadius: 6,
    borderWidth: 1,
    padding: 12,
  },
  dropdownHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
  viewAllBtn: {
    marginTop: 8,
    paddingVertical: 8,
    borderRadius: 4,
    borderWidth: 1,
    alignItems: "center",
  },
  profileCard: {
    width: 190,
    borderRadius: 6,
    borderWidth: 1,
    padding: 8,
  },
  profileItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 4,
  },
});
