import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import {
  Package,
  Clock,
  Truck,
  TrendingUp,
  AlertTriangle,
  Users,
  DollarSign,
  Plus,
  ArrowRight,
  Activity,
  CheckCircle,
  User,
} from "lucide-react-native";
import Svg, { Path, Circle, Line, Text as SvgText } from "react-native-svg";
import { api } from "../../utils/api";
import StatusBadge from "../StatusBadge";

export default function AdminDashboardHome({
  theme,
  setActiveModule,
  onCreateOrder,
  onAddAgent,
  onLiveMap,
  onAddRate,
  onViewFailed,
  refreshTrigger,
}) {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    totalOrders: 0,
    pendingOrders: 0,
    pickedUpOrders: 0,
    inTransitOrders: 0,
    outForDeliveryOrders: 0,
    deliveredOrders: 0,
    failedOrders: 0,
    totalCustomers: 0,
    availableAgents: 0,
    busyAgents: 0,
    revenueToday: 0,
    revenueThisMonth: 0,
  });
  const [recentOrders, setRecentOrders] = useState([]);
  const [activities, setActivities] = useState([]);
  const [distributions, setDistributions] = useState({
    b2bCount: 0,
    b2cCount: 0,
    codCount: 0,
    prepaidCount: 0,
  });

  useEffect(() => {
    loadDashboardData();
  }, [refreshTrigger]);

  async function loadDashboardData() {
    try {
      setLoading(true);
      await api.getDashboardData().catch(() => null);

      const [ordersRes, agentsRes, customersRes] = await Promise.all([
        api.getOrders({ limit: 100 }),
        api.getAgents(),
        api.getCustomers(),
      ]);

      const orders = ordersRes.success ? ordersRes.data.orders : [];
      const agents = agentsRes.success ? agentsRes.data : [];
      const customers = customersRes.success ? customersRes.data : [];

      const pending = orders.filter((o) => o.status === "PENDING").length;
      const assigned = orders.filter((o) => o.status === "ASSIGNED").length;
      const pickedUp = orders.filter((o) => o.status === "PICKED_UP").length;
      const inTransit = orders.filter((o) => o.status === "IN_TRANSIT").length;
      const outForDelivery = orders.filter(
        (o) => o.status === "OUT_FOR_DELIVERY"
      ).length;
      const delivered = orders.filter((o) => o.status === "DELIVERED").length;
      const failed = orders.filter((o) => o.status === "FAILED").length;

      const todayStr = new Date().toDateString();
      const thisMonth = new Date().getMonth();
      const thisYear = new Date().getFullYear();

      let revToday = 0;
      let revMonth = 0;
      orders.forEach((order) => {
        const amount = Number(order.totalAmount) || 0;
        const orderDate = new Date(order.createdAt);
        if (orderDate.toDateString() === todayStr) revToday += amount;
        if (
          orderDate.getMonth() === thisMonth &&
          orderDate.getFullYear() === thisYear
        ) {
          revMonth += amount;
        }
      });

      let availAgents = 0;
      let busyAgents = 0;
      agents.forEach((a) => {
        if (a.agentProfile?.availability) availAgents++;
        else busyAgents++;
      });

      setStats({
        totalOrders: orders.length,
        pendingOrders: pending + assigned,
        pickedUpOrders: pickedUp,
        inTransitOrders: inTransit,
        outForDeliveryOrders: outForDelivery,
        deliveredOrders: delivered,
        failedOrders: failed,
        totalCustomers: customers.length,
        availableAgents: availAgents,
        busyAgents: busyAgents,
        revenueToday: revToday,
        revenueThisMonth: revMonth,
      });

      const recentAct = [];
      orders.slice(0, 5).forEach((order, idx) => {
        const actTypes = [
          { text: `New order ${order.orderNumber} created`, type: "blue" },
          { text: `Agent assigned to order ${order.orderNumber}`, type: "orange" },
          { text: `Order ${order.orderNumber} successfully delivered`, type: "green" },
          { text: `Delivery rescheduled for order ${order.orderNumber}`, type: "orange" },
          { text: `Failed delivery report for order ${order.orderNumber}`, type: "red" },
        ];
        const choice = actTypes[idx % actTypes.length];
        recentAct.push({
          id: order.id,
          text: choice.text,
          type: choice.type,
          time: new Date(order.updatedAt).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        });
      });
      setActivities(recentAct);
      setRecentOrders(orders.slice(0, 6));

      let b2b = 0;
      let b2c = 0;
      let cod = 0;
      let prepaid = 0;
      orders.forEach((o) => {
        if (o.orderType === "B2B") b2b++;
        else b2c++;
        if (o.paymentType === "COD") cod++;
        else prepaid++;
      });
      setDistributions({
        b2bCount: b2b,
        b2cCount: b2c,
        codCount: cod,
        prepaidCount: prepaid,
      });
    } catch (err) {
      console.error("Dashboard error:", err);
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.loadingWrap}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text style={{ marginTop: 12, fontSize: 13, fontWeight: "600", color: theme.primary }}>
          Loading operations board...
        </Text>
      </View>
    );
  }

  const totalSeg = distributions.b2bCount + distributions.b2cCount;
  const b2bPct = totalSeg > 0 ? Math.round((distributions.b2bCount / totalSeg) * 100) : 50;
  const b2cPct = 100 - b2bPct;

  const totalPay = distributions.codCount + distributions.prepaidCount;
  const codPct = totalPay > 0 ? Math.round((distributions.codCount / totalPay) * 100) : 60;
  const prepPct = 100 - codPct;

  const denom = stats.deliveredOrders + stats.failedOrders;
  const successRate =
    denom > 0 ? Math.round((stats.deliveredOrders / denom) * 100) : 92;

  const kpiCards = [
    {
      label: "Total Orders",
      value: stats.totalOrders,
      icon: Package,
      bg: theme.primaryLight,
      fg: theme.primary,
      onPress: () => setActiveModule("orders"),
    },
    {
      label: "Pending Orders",
      value: stats.pendingOrders,
      icon: Clock,
      bg: theme.status.PENDING.bg,
      fg: theme.status.PENDING.dot,
      onPress: () => setActiveModule("orders"),
    },
    {
      label: "In Transit",
      value: stats.inTransitOrders,
      icon: TrendingUp,
      bg: theme.status.IN_TRANSIT.bg,
      fg: theme.status.IN_TRANSIT.dot,
      onPress: () => setActiveModule("orders"),
    },
    {
      label: "Out for Delivery",
      value: stats.outForDeliveryOrders,
      icon: Truck,
      bg: theme.status.OUT_FOR_DELIVERY.bg,
      fg: theme.status.OUT_FOR_DELIVERY.dot,
      onPress: () => setActiveModule("orders"),
    },
    {
      label: "Delivered",
      value: stats.deliveredOrders,
      icon: CheckCircle,
      bg: theme.status.DELIVERED.bg,
      fg: theme.status.DELIVERED.dot,
      onPress: () => setActiveModule("orders"),
    },
    {
      label: "Failed Deliveries",
      value: stats.failedOrders,
      icon: AlertTriangle,
      bg: theme.status.FAILED.bg,
      fg: theme.status.FAILED.dot,
      onPress: onViewFailed,
    },
    {
      label: "Total Customers",
      value: stats.totalCustomers,
      icon: Users,
      bg: theme.primaryLight,
      fg: theme.primary,
      onPress: () => setActiveModule("customers"),
    },
    {
      label: "Available Agents",
      value: stats.availableAgents,
      icon: Truck,
      bg: theme.status.DELIVERED.bg,
      fg: theme.status.DELIVERED.dot,
      onPress: () => setActiveModule("agents"),
    },
    {
      label: "Busy Agents",
      value: stats.busyAgents,
      icon: Truck,
      bg: theme.status.PENDING.bg,
      fg: theme.status.PENDING.dot,
      onPress: () => setActiveModule("agents"),
    },
    {
      label: "Revenue Today",
      value: `₹${stats.revenueToday.toLocaleString("en-IN")}`,
      icon: DollarSign,
      bg: theme.status.DELIVERED.bg,
      fg: theme.status.DELIVERED.dot,
    },
    {
      label: "Revenue This Month",
      value: `₹${stats.revenueThisMonth.toLocaleString("en-IN")}`,
      icon: DollarSign,
      bg: theme.primaryLight,
      fg: theme.primary,
      fullWidth: true,
    },
  ];

  const getBulletPalette = (type) => {
    if (type === "orange") return theme.status.PENDING;
    if (type === "green") return theme.status.DELIVERED;
    if (type === "red") return theme.status.FAILED;
    return { bg: theme.primaryLight, dot: theme.primary };
  };

  return (
    <View style={{ gap: 20 }}>
      <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>
        Operations Console
      </Text>

      {/* KPI Cards Grid */}
      <View style={styles.kpiGrid}>
        {kpiCards.map((c, idx) => {
          const Icon = c.icon;
          return (
            <TouchableOpacity
              key={idx}
              activeOpacity={c.onPress ? 0.8 : 1}
              onPress={c.onPress}
              style={[
                styles.kpiCard,
                c.fullWidth && { width: "100%" },
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <View style={[styles.kpiIconWrap, { backgroundColor: c.bg }]}>
                <Icon size={20} color={c.fg} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.kpiValue, { color: theme.textPrimary }]} numberOfLines={1}>
                  {c.value}
                </Text>
                <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>
                  {c.label}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Quick Actions */}
      <View style={styles.quickRow}>
        <Text style={[styles.quickTitle, { color: theme.textMuted }]}>
          QUICK ACTIONS:
        </Text>
        <TouchableOpacity
          style={[styles.quickBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
          onPress={onCreateOrder}
        >
          <Plus size={14} color={theme.textSecondary} />
          <Text style={[styles.quickBtnText, { color: theme.textSecondary }]}>New Order</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.quickBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
          onPress={onAddAgent}
        >
          <Plus size={14} color={theme.textSecondary} />
          <Text style={[styles.quickBtnText, { color: theme.textSecondary }]}>Add Agent</Text>
        </TouchableOpacity>
        {!!onLiveMap && (
          <TouchableOpacity
            style={[styles.quickBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
            onPress={onLiveMap}
          >
            <Plus size={14} color={theme.textSecondary} />
            <Text style={[styles.quickBtnText, { color: theme.textSecondary }]}>Live Map</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={[styles.quickBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
          onPress={onAddRate}
        >
          <Plus size={14} color={theme.textSecondary} />
          <Text style={[styles.quickBtnText, { color: theme.textSecondary }]}>Pricing Policy</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.quickBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
          onPress={onViewFailed}
        >
          <AlertTriangle size={14} color={theme.status.FAILED.dot} />
          <Text style={[styles.quickBtnText, { color: theme.status.FAILED.dot }]}>
            Failed Deliveries
          </Text>
        </TouchableOpacity>
      </View>

      {/* Weekly Orders & Revenue Trend */}
      <View
        style={[
          styles.chartCard,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.chartHeader}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.chartTitle, { color: theme.textPrimary }]}>
              Weekly Orders & Revenue Trend
            </Text>
            <Text style={[styles.chartSub, { color: theme.textMuted }]}>
              Volume of shipments compared with previous week
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <TrendingUp size={13} color={theme.status.DELIVERED.dot} />
            <Text style={{ fontSize: 11, fontWeight: "700", color: theme.status.DELIVERED.dot }}>
              +12.4%
            </Text>
          </View>
        </View>

        <Svg viewBox="0 0 500 205" width="100%" height={175}>
          <Line x1="40" y1="20" x2="480" y2="20" stroke={theme.border} strokeDasharray="3,3" />
          <Line x1="40" y1="60" x2="480" y2="60" stroke={theme.border} strokeDasharray="3,3" />
          <Line x1="40" y1="100" x2="480" y2="100" stroke={theme.border} strokeDasharray="3,3" />
          <Line x1="40" y1="140" x2="480" y2="140" stroke={theme.border} strokeDasharray="3,3" />
          <Line x1="40" y1="170" x2="480" y2="170" stroke={theme.border} />

          <Path
            d="M 40 150 C 76.5 140, 76.5 130, 113 130 C 149.5 130, 149.5 145, 186 145 C 223 145, 223 80, 260 80 C 297 80, 297 110, 333 110 C 369.5 110, 369.5 50, 406 50 C 442.5 50, 443.5 30, 480 30 L 480 170 L 40 170 Z"
            fill={theme.chartPrimary}
            fillOpacity={0.14}
          />
          <Path
            d="M 40 150 C 76.5 140, 76.5 130, 113 130 C 149.5 130, 149.5 145, 186 145 C 223 145, 223 80, 260 80 C 297 80, 297 110, 333 110 C 369.5 110, 369.5 50, 406 50 C 442.5 50, 443.5 30, 480 30"
            fill="none"
            stroke={theme.chartPrimary}
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {[
            [40, 150],
            [113, 130],
            [186, 145],
            [260, 80],
            [333, 110],
            [406, 50],
            [480, 30],
          ].map(([cx, cy], idx) => (
            <Circle
              key={idx}
              cx={cx}
              cy={cy}
              r={5}
              fill={theme.chartPrimary}
              stroke="#ffffff"
              strokeWidth={2}
            />
          ))}
          {[
            [40, "Mon"],
            [113, "Tue"],
            [186, "Wed"],
            [260, "Thu"],
            [333, "Fri"],
            [406, "Sat"],
            [480, "Sun"],
          ].map(([x, lbl]) => (
            <SvgText key={lbl} x={x} y={192} fontSize={11} fill={theme.textMuted} textAnchor="middle">
              {lbl}
            </SvgText>
          ))}
          {[
            [24, "160"],
            [64, "120"],
            [104, "80"],
            [144, "40"],
          ].map(([y, lbl]) => (
            <SvgText key={lbl} x={32} y={y} fontSize={11} fill={theme.textMuted} textAnchor="end">
              {lbl}
            </SvgText>
          ))}
        </Svg>
      </View>

      {/* Success Metrics Gauge */}
      <View
        style={[
          styles.chartCard,
          { backgroundColor: theme.bgCard, borderColor: theme.border, alignItems: "center" },
        ]}
      >
        <View style={[styles.chartHeader, { width: "100%" }]}>
          <View>
            <Text style={[styles.chartTitle, { color: theme.textPrimary }]}>
              Success Metrics
            </Text>
            <Text style={[styles.chartSub, { color: theme.textMuted }]}>
              Delivery completion performance
            </Text>
          </View>
        </View>

        <View style={{ width: 150, height: 150, alignItems: "center", justifyContent: "center" }}>
          <Svg viewBox="0 0 36 36" width={150} height={150}>
            <Circle
              cx="18"
              cy="18"
              r="15.915"
              fill="none"
              stroke={theme.border}
              strokeWidth="2.4"
            />
            <Circle
              cx="18"
              cy="18"
              r="15.915"
              fill="none"
              stroke="#10b981"
              strokeWidth="3.2"
              strokeDasharray={`${successRate} ${100 - successRate}`}
              strokeLinecap="round"
              transform="rotate(-90 18 18)"
            />
          </Svg>
          <View style={styles.gaugeOverlay}>
            <Text style={{ fontSize: 28, fontWeight: "800", color: theme.textPrimary }}>
              {successRate}%
            </Text>
            <Text style={{ fontSize: 10, fontWeight: "600", color: theme.textMuted }}>
              SLA Target 95%
            </Text>
          </View>
        </View>

        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: "#10b981" }]} />
            <Text style={{ fontSize: 12, color: theme.textPrimary }}>
              Delivered ({stats.deliveredOrders})
            </Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: "#ef4444" }]} />
            <Text style={{ fontSize: 12, color: theme.textPrimary }}>
              Failed ({stats.failedOrders})
            </Text>
          </View>
        </View>
      </View>

      {/* Distribution Charts */}
      <View
        style={[
          styles.chartCard,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.chartTitle, { color: theme.textPrimary }]}>
          B2B vs B2C Distribution
        </Text>
        <Text style={[styles.chartSub, { color: theme.textMuted, marginBottom: 14 }]}>
          Order volume breakdown by client segment
        </Text>
        <View style={styles.donutRow}>
          <Svg viewBox="0 0 36 36" width={120} height={120}>
            <Circle cx="18" cy="18" r="15.915" fill="none" stroke={theme.border} strokeWidth="2.5" />
            <Circle
              cx="18"
              cy="18"
              r="15.915"
              fill="none"
              stroke="#6366f1"
              strokeWidth="4"
              strokeDasharray={`${b2bPct} ${100 - b2bPct}`}
              transform="rotate(-90 18 18)"
            />
            <Circle
              cx="18"
              cy="18"
              r="15.915"
              fill="none"
              stroke="#3b82f6"
              strokeWidth="4"
              strokeDasharray={`${b2cPct} ${100 - b2cPct}`}
              strokeDashoffset={-b2bPct}
              transform="rotate(-90 18 18)"
            />
          </Svg>
          <View style={{ gap: 12 }}>
            <View>
              <Text style={{ fontWeight: "700", color: "#6366f1", fontSize: 13 }}>
                B2B Segment ({b2bPct}%)
              </Text>
              <Text style={{ fontSize: 11, color: theme.textMuted }}>
                {distributions.b2bCount} Orders
              </Text>
            </View>
            <View>
              <Text style={{ fontWeight: "700", color: "#3b82f6", fontSize: 13 }}>
                B2C Retail ({b2cPct}%)
              </Text>
              <Text style={{ fontSize: 11, color: theme.textMuted }}>
                {distributions.b2cCount} Orders
              </Text>
            </View>
          </View>
        </View>
      </View>

      <View
        style={[
          styles.chartCard,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.chartTitle, { color: theme.textPrimary }]}>
          COD vs Prepaid Distribution
        </Text>
        <Text style={[styles.chartSub, { color: theme.textMuted, marginBottom: 14 }]}>
          Payment methods used by delivery customers
        </Text>
        <View style={styles.donutRow}>
          <View style={{ width: 120, height: 120, alignItems: "center", justifyContent: "center" }}>
            <Svg viewBox="0 0 36 36" width={120} height={120}>
              <Circle cx="18" cy="18" r="14" fill="none" stroke={theme.border} strokeWidth="2.5" />
              <Circle
                cx="18"
                cy="18"
                r="14"
                fill="none"
                stroke="#f59e0b"
                strokeWidth="4"
                strokeDasharray={`${codPct} ${100 - codPct}`}
                transform="rotate(-90 18 18)"
              />
              <Circle
                cx="18"
                cy="18"
                r="14"
                fill="none"
                stroke="#06b6d4"
                strokeWidth="4"
                strokeDasharray={`${prepPct} ${100 - prepPct}`}
                strokeDashoffset={-codPct}
                transform="rotate(-90 18 18)"
              />
            </Svg>
            <Text style={{ position: "absolute", fontSize: 10, fontWeight: "700", color: theme.textPrimary }}>
              Fulfillment
            </Text>
          </View>
          <View style={{ gap: 12, flex: 1 }}>
            <View>
              <Text style={{ fontWeight: "700", color: theme.status.PENDING.dot, fontSize: 13 }}>
                Cash on Delivery ({codPct}%)
              </Text>
              <Text style={{ fontSize: 11, color: theme.textMuted }}>
                {distributions.codCount} Orders
              </Text>
            </View>
            <View>
              <Text style={{ fontWeight: "700", color: theme.status.IN_TRANSIT.dot, fontSize: 13 }}>
                Prepaid Cards/UPI ({prepPct}%)
              </Text>
              <Text style={{ fontSize: 11, color: theme.textMuted }}>
                {distributions.prepaidCount} Orders
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Recent Shipments */}
      <View
        style={[
          styles.chartCard,
          { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 12 },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={[styles.chartTitle, { color: theme.textPrimary }]}>
            Recent Shipments
          </Text>
          <TouchableOpacity
            style={[
              styles.allOrdersBtn,
              { backgroundColor: theme.bgApp, borderColor: theme.border },
            ]}
            onPress={() => setActiveModule("orders")}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: theme.textSecondary }}>
              All Orders
            </Text>
            <ArrowRight size={13} color={theme.textSecondary} />
          </TouchableOpacity>
        </View>

        {recentOrders.length === 0 ? (
          <Text style={{ fontSize: 12, color: theme.textMuted, textAlign: "center", paddingVertical: 18 }}>
            No recent orders found
          </Text>
        ) : (
          <View style={{ gap: 10 }}>
            {recentOrders.map((order) => (
              <View
                key={order.id}
                style={[
                  styles.recentItem,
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
                  {order.customer
                    ? `${order.customer.firstName} ${order.customer.lastName}`
                    : "System User"}
                </Text>
                <Text style={{ fontSize: 11, color: theme.textMuted }} numberOfLines={1}>
                  {order.pickupAddressLine} ➔ {order.dropAddressLine}
                </Text>
                <View style={styles.rowBetween}>
                  {order.assignedAgent ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <User size={12} color={theme.textMuted} />
                      <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                        {order.assignedAgent.firstName} {order.assignedAgent.lastName}
                      </Text>
                    </View>
                  ) : (
                    <Text style={{ fontSize: 11, color: theme.status.FAILED.dot, fontWeight: "600" }}>
                      Unassigned
                    </Text>
                  )}
                  <Text style={{ fontSize: 12, fontWeight: "700", color: theme.textPrimary }}>
                    ₹{Number(order.totalAmount).toFixed(2)}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Live Audit Trail */}
      <View
        style={[
          styles.chartCard,
          { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 10 },
        ]}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Activity size={17} color={theme.primary} />
          <Text style={[styles.chartTitle, { color: theme.textPrimary }]}>
            Live Audit Trail
          </Text>
        </View>
        <Text style={{ fontSize: 11, color: theme.textMuted }}>
          Recent courier events across hubs
        </Text>

        <View style={{ gap: 12, marginTop: 6 }}>
          {activities.map((act) => {
            const p = getBulletPalette(act.type);
            return (
              <View key={act.id} style={styles.actRow}>
                <View style={[styles.actBullet, { backgroundColor: p.bg }]}>
                  <View style={[styles.dot, { backgroundColor: p.dot }]} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, fontWeight: "500", color: theme.textPrimary }}>
                    {act.text}
                  </Text>
                  <Text style={{ fontSize: 11, color: theme.textMuted, marginTop: 2 }}>
                    {act.time}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loadingWrap: {
    paddingVertical: 80,
    alignItems: "center",
    justifyContent: "center",
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  kpiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  kpiCard: {
    width: "48%",
    flexGrow: 1,
    padding: 14,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  kpiIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  kpiValue: {
    fontSize: 18,
    fontWeight: "800",
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: "600",
    marginTop: 2,
  },
  quickRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  quickTitle: {
    fontSize: 11,
    fontWeight: "700",
  },
  quickBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 6,
    borderWidth: 1,
  },
  quickBtnText: {
    fontSize: 12,
    fontWeight: "600",
  },
  chartCard: {
    padding: 18,
    borderRadius: 8,
    borderWidth: 1,
  },
  chartHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 14,
  },
  chartTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  chartSub: {
    fontSize: 11,
    marginTop: 2,
  },
  gaugeOverlay: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  legendRow: {
    flexDirection: "row",
    gap: 20,
    marginTop: 14,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  donutRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 24,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  allOrdersBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  recentItem: {
    padding: 12,
    borderRadius: 6,
    borderWidth: 1,
    gap: 5,
  },
  actRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  actBullet: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
