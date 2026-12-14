import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  Platform,
} from "react-native";
import { Search, ArrowLeft, Printer } from "lucide-react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import StatusBadge from "../StatusBadge";

const FILTER_MODES = ["ALL", "PENDING", "IN_TRANSIT", "DELIVERED", "CANCELLED"];

export default function MyOrdersTab({
  theme,
  customerOrders,
  selectedOrderId,
  onSelectOrderId,
  onTrackOrder,
}) {
  const [ordersSearch, setOrdersSearch] = useState("");
  const [ordersFilter, setOrdersFilter] = useState("ALL");
  const [ordersPage, setOrdersPage] = useState(1);
  const ordersLimit = 6;

  const handleDownloadInvoice = async (order) => {
    try {
      const html = `
        <html>
          <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 32px; color: #09090b;">
            <div style="border-bottom: 2px solid #18181b; padding-bottom: 16px; margin-bottom: 24px; display: flex; justify-content: space-between;">
              <div>
                <h1 style="margin: 0; font-size: 22px;">LastMile Logistics</h1>
                <p style="margin: 4px 0 0; color: #71717a; font-size: 12px;">Shipment Tax Invoice & Consignment Receipt</p>
              </div>
              <div style="text-align: right;">
                <h2 style="margin: 0; font-size: 18px;">#${order.orderNumber}</h2>
                <p style="margin: 4px 0 0; color: #71717a; font-size: 12px;">${new Date(order.createdAt).toLocaleString()}</p>
              </div>
            </div>
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 13px;">
              <tr>
                <td style="padding: 8px 0; color: #71717a; width: 180px;"><strong>Status</strong></td>
                <td style="padding: 8px 0;"><strong>${order.status}</strong></td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #71717a;"><strong>Sender (Pickup)</strong></td>
                <td style="padding: 8px 0;">${order.senderName || "N/A"} • ${order.senderPhone || "N/A"} • ${order.senderEmail || "N/A"}<br>${order.senderAddress || order.pickupAddressLine} (${order.pickupPincode})</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #71717a;"><strong>Receiver (Delivery)</strong></td>
                <td style="padding: 8px 0;">${order.receiverName || "N/A"} • ${order.receiverPhone || "N/A"} • ${order.receiverEmail || "N/A"}<br>${order.receiverAddress || order.dropAddressLine} (${order.dropPincode})</td>
              </tr>
              ${order.status === "DELIVERED" && order.deliveredToName ? `
              <tr>
                <td style="padding: 8px 0; color: #71717a;"><strong>Delivery Confirmation</strong></td>
                <td style="padding: 8px 0;">Confirmed with ${order.deliveredToName}</td>
              </tr>
              ` : ""}
              <tr>
                <td style="padding: 8px 0; color: #71717a;"><strong>Actual / Billable Weight</strong></td>
                <td style="padding: 8px 0;">${order.actualWeight} Kg / ${Number(order.billableWeight).toFixed(2)} Kg</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #71717a;"><strong>Dimensions</strong></td>
                <td style="padding: 8px 0;">${order.lengthCm} x ${order.widthCm} x ${order.heightCm} cm</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #71717a;"><strong>Payment Type</strong></td>
                <td style="padding: 8px 0;">${order.paymentType} (${order.orderType})</td>
              </tr>
            </table>
            <div style="border-top: 1px solid #e4e4e7; padding-top: 16px; text-align: right;">
              <p style="font-size: 16px; margin: 0;">Total Charges: <strong>₹${Number(order.totalAmount).toFixed(2)}</strong></p>
            </div>
          </body>
        </html>
      `;
      if (Platform.OS === "web") {
        await Print.printAsync({ html });
        return;
      }
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: "application/pdf",
          dialogTitle: `Invoice #${order.orderNumber}`,
        });
      } else {
        await Print.printAsync({ html });
      }
    } catch (err) {
      Alert.alert("Invoice Error", err.message || "Could not generate invoice.");
    }
  };

  if (selectedOrderId) {
    const order = customerOrders.find((o) => o.id === selectedOrderId);
    if (!order) return null;

    return (
      <View style={{ gap: 16 }}>
        <View style={styles.detailHeaderRow}>
          <TouchableOpacity
            style={[
              styles.secondaryBtn,
              { backgroundColor: theme.bgApp, borderColor: theme.border },
            ]}
            onPress={() => onSelectOrderId(null)}
          >
            <ArrowLeft size={14} color={theme.textSecondary} />
            <Text style={[styles.secondaryBtnText, { color: theme.textSecondary }]}>
              Back to list
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.secondaryBtn,
              { backgroundColor: theme.bgApp, borderColor: theme.border },
            ]}
            onPress={() => handleDownloadInvoice(order)}
          >
            <Printer size={14} color={theme.textSecondary} />
            <Text style={[styles.secondaryBtnText, { color: theme.textSecondary }]}>
              Download Invoice
            </Text>
          </TouchableOpacity>
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 18 },
          ]}
        >
          <View style={[styles.orderHero, { borderBottomColor: theme.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.orderHeroTitle, { color: theme.textPrimary }]}>
                Order Number: #{order.orderNumber}
              </Text>
              <Text style={[styles.orderHeroDate, { color: theme.textMuted }]}>
                Logged: {new Date(order.createdAt).toLocaleString()}
              </Text>
            </View>
            <StatusBadge status={order.status} theme={theme} />
          </View>

          <View style={styles.detailSections}>
            <View style={{ gap: 6 }}>
              <Text style={[styles.subHeading, { color: theme.textPrimary }]}>
                Sender & Receiver Parties
              </Text>
              <Text style={[styles.detailText, { color: theme.textSecondary }]}>
                <Text style={{ fontWeight: "700" }}>Sender: </Text>
                {order.senderName || `${order.customer?.firstName || ""} ${order.customer?.lastName || ""}`.trim()} ({order.senderPhone || order.customer?.phone || "N/A"} • {order.senderEmail || order.customer?.email || "N/A"})
              </Text>
              <Text style={[styles.detailText, { color: theme.textSecondary }]}>
                <Text style={{ fontWeight: "700" }}>Pickup: </Text>
                {order.senderAddress || order.pickupAddressLine} ({order.pickupPincode})
              </Text>
              <Text style={[styles.detailText, { color: theme.textMuted, marginVertical: 2 }]}>
                ➔
              </Text>
              <Text style={[styles.detailText, { color: theme.textSecondary }]}>
                <Text style={{ fontWeight: "700" }}>Receiver: </Text>
                {order.receiverName || "Recipient"} ({order.receiverPhone || "N/A"} • {order.receiverEmail || "N/A"})
              </Text>
              <Text style={[styles.detailText, { color: theme.textSecondary }]}>
                <Text style={{ fontWeight: "700" }}>Destination: </Text>
                {order.receiverAddress || order.dropAddressLine} ({order.dropPincode})
              </Text>
              {order.status === "DELIVERED" && !!order.deliveredToName && (
                <Text style={[styles.detailText, { color: theme.status.DELIVERED.dot, fontWeight: "700", marginTop: 2 }]}>
                  Confirmed Delivered To: {order.deliveredToName}
                </Text>
              )}
            </View>

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            <View style={{ gap: 6 }}>
              <Text style={[styles.subHeading, { color: theme.textPrimary }]}>
                Consignment Dimensions
              </Text>
              <Text style={[styles.detailText, { color: theme.textSecondary }]}>
                Weight: <Text style={{ fontWeight: "700" }}>{order.actualWeight} Kg</Text>
              </Text>
              <Text style={[styles.detailText, { color: theme.textSecondary }]}>
                Dimensions:{" "}
                <Text style={{ fontWeight: "700" }}>
                  {order.lengthCm} x {order.widthCm} x {order.heightCm} cm
                </Text>
              </Text>
              <Text style={[styles.detailText, { color: theme.textSecondary }]}>
                Payment Type: <Text style={{ fontWeight: "700" }}>{order.paymentType}</Text>
              </Text>
              <Text style={[styles.detailText, { color: theme.textSecondary }]}>
                Estimated Charges:{" "}
                <Text style={{ fontWeight: "800", color: theme.primary, fontSize: 14 }}>
                  ₹{order.totalAmount}
                </Text>
              </Text>
            </View>
          </View>
        </View>
      </View>
    );
  }

  const filteredOrders = customerOrders.filter((o) => {
    const matchesSearch = o.orderNumber
      .toLowerCase()
      .includes(ordersSearch.toLowerCase());
    if (ordersFilter === "ALL") return matchesSearch;
    if (ordersFilter === "PENDING")
      return matchesSearch && ["PENDING", "ASSIGNED"].includes(o.status);
    if (ordersFilter === "IN_TRANSIT")
      return (
        matchesSearch &&
        ["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"].includes(o.status)
      );
    return matchesSearch && o.status === ordersFilter;
  });

  const totalOrdersPages = Math.ceil(filteredOrders.length / ordersLimit);
  const paginatedOrders = filteredOrders.slice(
    (ordersPage - 1) * ordersLimit,
    ordersPage * ordersLimit
  );

  return (
    <View style={{ gap: 16 }}>
      {/* Filters & Search Card */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 12 },
        ]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterPills}
        >
          {FILTER_MODES.map((mode) => {
            const active = ordersFilter === mode;
            return (
              <TouchableOpacity
                key={mode}
                onPress={() => {
                  setOrdersFilter(mode);
                  setOrdersPage(1);
                }}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: active ? theme.primary : theme.bgApp,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "700",
                    color: active ? theme.textActiveItem : theme.textSecondary,
                  }}
                >
                  {mode}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View
          style={[
            styles.searchBox,
            { backgroundColor: theme.bgApp, borderColor: theme.border },
          ]}
        >
          <Search size={16} color={theme.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: theme.textPrimary }]}
            placeholder="Search by order code..."
            placeholderTextColor={theme.textMuted}
            value={ordersSearch}
            onChangeText={(text) => {
              setOrdersSearch(text);
              setOrdersPage(1);
            }}
          />
        </View>
      </View>

      {/* Orders List */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        {paginatedOrders.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              No shipments match the filter query.
            </Text>
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            {paginatedOrders.map((o) => (
              <View
                key={o.id}
                style={[
                  styles.orderRowCard,
                  { backgroundColor: theme.bgApp, borderColor: theme.border },
                ]}
              >
                <View style={styles.orderRowTop}>
                  <Text style={[styles.orderNum, { color: theme.textPrimary }]}>
                    #{o.orderNumber}
                  </Text>
                  <StatusBadge status={o.status} theme={theme} />
                </View>

                <View style={styles.orderMetaGrid}>
                  <Text style={[styles.metaItem, { color: theme.textSecondary }]}>
                    {o.pickupPincode} ➔ {o.dropPincode}
                  </Text>
                  <Text style={[styles.metaItem, { color: theme.textMuted }]}>
                    {o.paymentType} • {o.actualWeight} Kg
                  </Text>
                  <Text style={[styles.metaCharge, { color: theme.textPrimary }]}>
                    ₹{o.totalAmount}
                  </Text>
                </View>

                <View style={styles.rowActions}>
                  <TouchableOpacity
                    style={[
                      styles.rowBtn,
                      {
                        backgroundColor: theme.bgCard,
                        borderColor: theme.border,
                        borderWidth: 1,
                      },
                    ]}
                    onPress={() => onSelectOrderId(o.id)}
                  >
                    <Text style={{ fontSize: 11, fontWeight: "600", color: theme.textSecondary }}>
                      Details
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.rowBtn, { backgroundColor: theme.primary }]}
                    onPress={() => onTrackOrder(o.id)}
                  >
                    <Text style={{ fontSize: 11, fontWeight: "700", color: theme.textActiveItem }}>
                      Track
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}

            {totalOrdersPages > 1 && (
              <View style={styles.pagination}>
                <TouchableOpacity
                  disabled={ordersPage === 1}
                  onPress={() => setOrdersPage((p) => p - 1)}
                  style={[
                    styles.pageBtn,
                    {
                      backgroundColor: theme.bgApp,
                      borderColor: theme.border,
                      opacity: ordersPage === 1 ? 0.5 : 1,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: theme.textSecondary }}>
                    Prev
                  </Text>
                </TouchableOpacity>
                <Text style={{ fontSize: 12, color: theme.textMuted }}>
                  Page {ordersPage} of {totalOrdersPages}
                </Text>
                <TouchableOpacity
                  disabled={ordersPage === totalOrdersPages}
                  onPress={() => setOrdersPage((p) => p + 1)}
                  style={[
                    styles.pageBtn,
                    {
                      backgroundColor: theme.bgApp,
                      borderColor: theme.border,
                      opacity: ordersPage === totalOrdersPages ? 0.5 : 1,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: theme.textSecondary }}>
                    Next
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 16,
    borderRadius: 6,
    borderWidth: 1,
  },
  filterPills: {
    flexDirection: "row",
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 5,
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
  searchInput: {
    flex: 1,
    fontSize: 13,
  },
  emptyBox: {
    paddingVertical: 32,
    alignItems: "center",
  },
  emptyText: {
    fontSize: 12,
  },
  orderRowCard: {
    padding: 14,
    borderRadius: 4,
    borderWidth: 1,
    gap: 8,
  },
  orderRowTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  orderNum: {
    fontSize: 13,
    fontWeight: "800",
  },
  orderMetaGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  metaItem: {
    fontSize: 12,
    fontWeight: "600",
  },
  metaCharge: {
    fontSize: 13,
    fontWeight: "800",
  },
  rowActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 4,
  },
  rowBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 4,
  },
  pagination: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 10,
    marginTop: 6,
  },
  pageBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
    borderWidth: 1,
  },
  detailHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 5,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 12,
    fontWeight: "600",
  },
  orderHero: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    borderBottomWidth: 1,
    paddingBottom: 14,
    gap: 10,
  },
  orderHeroTitle: {
    fontSize: 16,
    fontWeight: "900",
  },
  orderHeroDate: {
    fontSize: 12,
    marginTop: 2,
  },
  detailSections: {
    gap: 14,
  },
  subHeading: {
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 4,
  },
  detailText: {
    fontSize: 12,
    lineHeight: 18,
  },
  divider: {
    height: 1,
    width: "100%",
  },
});
