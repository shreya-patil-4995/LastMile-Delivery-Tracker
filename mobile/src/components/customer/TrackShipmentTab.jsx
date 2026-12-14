import React, { useState, useEffect, useMemo } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
} from "react-native";
import {
  Compass,
  CheckCircle2,
  User,
  ArrowLeft,
  LocateFixed,
  MapPin,
  Star,
} from "lucide-react-native";
import StatusBadge from "../StatusBadge";
import LeafletMapView from "../LeafletMapView";
import AiEtaCard from "../AiEtaCard";
import { api } from "../../utils/api";
import { getCurrentGpsCoordinates } from "../../utils/location";

const STEPS = [
  { label: "Order Created", key: "PENDING" },
  { label: "Agent Assigned", key: "ASSIGNED" },
  { label: "Picked Up", key: "PICKED_UP" },
  { label: "In Transit", key: "IN_TRANSIT" },
  { label: "Out For Delivery", key: "OUT_FOR_DELIVERY" },
  { label: "Delivered", key: "DELIVERED" },
];

function buildCustomerLiveMapHtml(agentLoc, customerGps, geoapifyKey) {
  const center = agentLoc
    ? [agentLoc.latitude, agentLoc.longitude]
    : customerGps
    ? [customerGps.latitude, customerGps.longitude]
    : [18.5204, 73.8567];

  const tileUrl = geoapifyKey
    ? `https://maps.geoapify.com/v1/tile/positron/{z}/{x}/{y}.png?apiKey=${geoapifyKey}`
    : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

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
          const map = L.map("map", { zoomControl: true }).setView(${JSON.stringify(center)}, 14);
          L.tileLayer("${tileUrl}", { maxZoom: 19 }).addTo(map);

          const agentIcon = L.divIcon({
            className: "",
            html: '<div style="background:#2563eb;border:2px solid #fff;width:16px;height:16px;border-radius:50%;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>',
            iconSize: [16, 16], iconAnchor: [8, 8]
          });
          const custIcon = L.divIcon({
            className: "",
            html: '<div style="background:#10b981;border:2px solid #fff;width:14px;height:14px;border-radius:50%;box-shadow:0 2px 6px rgba(0,0,0,0.3);"></div>',
            iconSize: [14, 14], iconAnchor: [7, 7]
          });

          let agentMarker = ${
            agentLoc
              ? `L.marker([${agentLoc.latitude}, ${agentLoc.longitude}], { icon: agentIcon }).addTo(map).bindPopup("<b>Delivery Partner (Live GPS)</b>")`
              : "null"
          };
          let custMarker = ${
            customerGps
              ? `L.marker([${customerGps.latitude}, ${customerGps.longitude}], { icon: custIcon }).addTo(map).bindPopup("<b>Your Current GPS</b>")`
              : "null"
          };

          window.addEventListener("message", function (event) {
            try {
              const msg = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
              if (msg && msg.type === "agentGps" && msg.latitude != null) {
                if (agentMarker) {
                  agentMarker.setLatLng([msg.latitude, msg.longitude]);
                } else {
                  agentMarker = L.marker([msg.latitude, msg.longitude], { icon: agentIcon }).addTo(map).bindPopup("<b>Delivery Partner (Live GPS)</b>");
                }
              }
            } catch (e) {}
          });
        </script>
      </body>
    </html>
  `;
}

export default function TrackShipmentTab({
  theme,
  customerOrders,
  selectedOrderId,
  onSelectOrderId,
  liveAgentLocations = {},
  geoapifyKey = "",
}) {
  const [detailedOrder, setDetailedOrder] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [showLiveMap, setShowLiveMap] = useState(false);
  const [customerGps, setCustomerGps] = useState(null);
  const [locatingCustomer, setLocatingCustomer] = useState(false);
  const [ratingDraft, setRatingDraft] = useState(5);
  const [feedbackDraft, setFeedbackDraft] = useState("");
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const cachedOrder = customerOrders.find((o) => o.id === selectedOrderId);
  const activeOrder = detailedOrder || cachedOrder;

  const agentLocation =
    (activeOrder?.assignedAgentId &&
      liveAgentLocations[activeOrder.assignedAgentId]) ||
    activeOrder?.assignedAgent?.agentProfile?.location ||
    null;

  const liveMapHtml = useMemo(() => {
    if (!showLiveMap) return "";
    return buildCustomerLiveMapHtml(agentLocation, customerGps, geoapifyKey);
  }, [showLiveMap, activeOrder?.id, customerGps?.latitude, customerGps?.longitude, geoapifyKey]);

  const liveMapMessage = useMemo(() => {
    if (!showLiveMap || !agentLocation) return null;
    return {
      type: "agentGps",
      latitude: agentLocation.latitude,
      longitude: agentLocation.longitude,
    };
  }, [showLiveMap, agentLocation?.latitude, agentLocation?.longitude]);

  const handleLocateMe = async () => {
    try {
      setLocatingCustomer(true);
      const coords = await getCurrentGpsCoordinates();
      setCustomerGps(coords);
      setShowLiveMap(true);
    } catch (err) {
      Alert.alert(
        "GPS Unavailable",
        err.message || "Could not get your current GPS coordinates."
      );
    } finally {
      setLocatingCustomer(false);
    }
  };

  const handleSubmitFeedback = async () => {
    if (!activeOrder?.id) return;
    try {
      setSubmittingFeedback(true);
      const res = await api.submitOrderFeedback(
        activeOrder.id,
        ratingDraft,
        feedbackDraft
      );
      if (res.success) {
        const refreshed = await api.getOrderById(activeOrder.id);
        if (refreshed.success && refreshed.data) {
          setDetailedOrder(refreshed.data);
        }
        Alert.alert("Thank You", "Your delivery rating has been saved.");
      }
    } catch (err) {
      Alert.alert("Error", err.message || "Could not submit delivery rating.");
    } finally {
      setSubmittingFeedback(false);
    }
  };

  useEffect(() => {
    setRatingDraft(5);
    setFeedbackDraft("");
    if (!selectedOrderId) {
      setDetailedOrder(null);
      return;
    }

    let cancelled = false;
    setLoadingDetail(true);
    api
      .getOrderById(selectedOrderId)
      .then((res) => {
        if (!cancelled && res.success && res.data) {
          setDetailedOrder(res.data);
        }
      })
      .catch((err) => console.error("Failed to load order detail:", err))
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedOrderId, cachedOrder?.status, cachedOrder?.assignedAgentId]);

  if (!selectedOrderId) {
    return (
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.cardHeader}>
          <Compass size={18} color={theme.primary} />
          <Text style={[styles.cardTitle, { color: theme.primary }]}>
            Track Active Shipments
          </Text>
        </View>

        {customerOrders.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              No shipments registered yet.
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {customerOrders.map((o) => (
              <View
                key={o.id}
                style={[
                  styles.listItem,
                  {
                    backgroundColor: theme.bgApp,
                    borderColor: theme.border,
                  },
                ]}
              >
                <View style={styles.listTop}>
                  <Text style={[styles.orderNum, { color: theme.textPrimary }]}>
                    #{o.orderNumber}
                  </Text>
                  <StatusBadge status={o.status} theme={theme} />
                </View>

                <Text style={[styles.routeText, { color: theme.textSecondary }]}>
                  {o.pickupAddressLine} ➔ {o.dropAddressLine}
                </Text>

                <View style={styles.listBottom}>
                  <Text style={[styles.dateText, { color: theme.textMuted }]}>
                    {new Date(o.createdAt).toLocaleDateString()}
                  </Text>
                  <TouchableOpacity
                    style={[styles.trackBtn, { backgroundColor: theme.primary }]}
                    onPress={() => onSelectOrderId(o.id)}
                  >
                    <Text style={[styles.trackBtnText, { color: theme.textActiveItem }]}>
                      Track Shipment
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        )}
      </View>
    );
  }

  const order = detailedOrder || cachedOrder;
  if (!order) return null;

  const getStepIndex = (status) => {
    if (status === "FAILED" || status === "CANCELLED") return -1;
    return STEPS.findIndex((s) => s.key === status);
  };

  const currentStepIdx = getStepIndex(order.status);

  return (
    <View style={styles.detailContainer}>
      {/* Top Bar: Back + Status Badge */}
      <View style={styles.topRow}>
        <TouchableOpacity
          style={[
            styles.backBtn,
            {
              backgroundColor: theme.bgApp,
              borderColor: theme.border,
            },
          ]}
          onPress={() => onSelectOrderId(null)}
        >
          <ArrowLeft size={14} color={theme.textSecondary} />
          <Text style={[styles.backBtnText, { color: theme.textSecondary }]}>
            Back to List
          </Text>
        </TouchableOpacity>

        <StatusBadge status={order.status} theme={theme} size="md" />
      </View>

      {/* Horizontal Progress Timeline */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>
          DELIVERY PROGRESS STATUS
        </Text>

        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.timelineWrapper}>
            {/* Track background line */}
            <View
              style={[
                styles.trackLineBg,
                { backgroundColor: theme.border },
              ]}
            />
            {/* Completed progress line */}
            {currentStepIdx >= 0 && (
              <View
                style={[
                  styles.trackLineFill,
                  {
                    width: `${(currentStepIdx / (STEPS.length - 1)) * 84}%`,
                    backgroundColor:
                      order.status === "FAILED" ? "#ef4444" : theme.primary,
                  },
                ]}
              />
            )}

            {STEPS.map((s, idx) => {
              const isPast = currentStepIdx >= idx;
              const isCurrent = currentStepIdx === idx;
              const isFailed = order.status === "FAILED" && idx === 5;

              let stepColor = theme.border;
              let textWeight = "500";
              let textColor = theme.textMuted;

              if (isCurrent) {
                stepColor = isFailed ? "#ef4444" : theme.primary;
                textWeight = "800";
                textColor = theme.textPrimary;
              } else if (isPast) {
                stepColor = isFailed ? "#ef4444" : "#10b981";
                textWeight = "700";
                textColor = theme.textSecondary;
              }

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
                      <CheckCircle2 size={17} color="#ffffff" />
                    ) : (
                      <View
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: 5,
                          backgroundColor: stepColor,
                        }}
                      />
                    )}
                  </View>

                  <Text
                    style={[
                      styles.stepLabel,
                      { color: textColor, fontWeight: textWeight },
                    ]}
                  >
                    {isFailed ? "Delivery Failed" : s.label}
                  </Text>

                  {isCurrent && (
                    <Text style={[styles.currentBadge, { color: stepColor }]}>
                      CURRENT STAGE
                    </Text>
                  )}
                </View>
              );
            })}
          </View>
        </ScrollView>
      </View>

      {/* Shipment Information Panel */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>
          SHIPMENT INFORMATION
        </Text>
        <View style={styles.infoTable}>
          <InfoRow
            label="Order Number"
            value={`#${order.orderNumber}`}
            valueColor={theme.primary}
            valueBold
            theme={theme}
          />
          <InfoRow
            label="Sender (Pickup)"
            value={`${order.senderName || `${order.customer?.firstName || ""} ${order.customer?.lastName || ""}`.trim()} • ${order.senderPhone || order.customer?.phone || "N/A"} • ${order.senderEmail || order.customer?.email || "N/A"}`}
            theme={theme}
          />
          <InfoRow
            label="Pickup Address"
            value={`${order.senderAddress || order.pickupAddressLine} (${order.pickupPincode})`}
            theme={theme}
          />
          <InfoRow
            label="Receiver (Delivery)"
            value={`${order.receiverName || "Recipient"} • ${order.receiverPhone || "N/A"} • ${order.receiverEmail || "N/A"}`}
            theme={theme}
          />
          <InfoRow
            label="Delivery Address"
            value={`${order.receiverAddress || order.dropAddressLine} (${order.dropPincode})`}
            theme={theme}
          />
          {order.status === "DELIVERED" && !!order.deliveredToName && (
            <InfoRow
              label="Delivery Confirmed"
              value={`Handed to ${order.deliveredToName}${order.deliveryConfirmedAt ? ` • ${new Date(order.deliveryConfirmedAt).toLocaleString()}` : ""}`}
              valueColor={theme.status.DELIVERED.dot}
              valueBold
              theme={theme}
            />
          )}
          <InfoRow
            label="Volumetric Weight"
            value={`${Number(order.volumetricWeight).toFixed(2)} kg`}
            theme={theme}
          />
          <InfoRow
            label="Billable Weight"
            value={`${Number(order.billableWeight).toFixed(2)} kg`}
            theme={theme}
          />
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: theme.textMuted }]}>
              Payment Option
            </Text>
            <View
              style={[
                styles.paymentBadge,
                { backgroundColor: theme.border },
              ]}
            >
              <Text style={{ color: theme.textPrimary, fontSize: 10, fontWeight: "700" }}>
                {order.paymentType}
              </Text>
            </View>
          </View>
          <InfoRow
            label="Courier Charges"
            value={`₹${Number(order.totalAmount).toFixed(2)}`}
            valueBold
            theme={theme}
          />
        </View>
      </View>

      {/* Courier Delivery Partner & Activity Logs */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 18 },
        ]}
      >
          <View>
            <View style={styles.partnerHeaderRow}>
              <Text style={[styles.sectionTitle, { color: theme.textMuted, marginBottom: 0 }]}>
                COURIER DELIVERY PARTNER
              </Text>
              <View style={{ flexDirection: "row", gap: 6 }}>
                <TouchableOpacity
                  onPress={handleLocateMe}
                  disabled={locatingCustomer}
                  style={[
                    styles.miniGpsBtn,
                    { backgroundColor: theme.bgApp, borderColor: theme.border },
                  ]}
                >
                  <LocateFixed size={12} color={theme.primary} />
                  <Text style={{ fontSize: 10, fontWeight: "700", color: theme.primary }}>
                    {locatingCustomer ? "Locating..." : "My GPS"}
                  </Text>
                </TouchableOpacity>
                {agentLocation && (
                  <TouchableOpacity
                    onPress={() => setShowLiveMap(!showLiveMap)}
                    style={[
                      styles.miniGpsBtn,
                      {
                        backgroundColor: showLiveMap ? theme.primary : theme.bgApp,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <MapPin
                      size={12}
                      color={showLiveMap ? theme.textActiveItem : theme.primary}
                    />
                    <Text
                      style={{
                        fontSize: 10,
                        fontWeight: "700",
                        color: showLiveMap ? theme.textActiveItem : theme.primary,
                      }}
                    >
                      {showLiveMap ? "Hide Map" : "Live Map"}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {order.assignedAgent ? (
              <View
                style={[
                  styles.partnerBox,
                  { backgroundColor: theme.bgApp, borderColor: theme.border, marginTop: 12 },
                ]}
              >
                <View
                  style={[
                    styles.partnerAvatar,
                    { backgroundColor: theme.primaryLight },
                  ]}
                >
                  <User size={19} color={theme.primary} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.partnerName, { color: theme.textPrimary }]}>
                    {order.assignedAgent.firstName} {order.assignedAgent.lastName}
                  </Text>
                  <Text style={[styles.partnerMeta, { color: theme.textMuted }]}>
                    Phone: {order.assignedAgent.phone || "N/A"}
                  </Text>
                  {order.assignedAgent.agentProfile && (
                    <Text style={[styles.partnerMeta, { color: theme.textMuted, fontWeight: "600" }]}>
                      Vehicle: {order.assignedAgent.agentProfile.vehicleType} (
                      {order.assignedAgent.agentProfile.vehicleNumber})
                    </Text>
                  )}
                  {agentLocation && (
                    <Text style={{ fontSize: 10, color: theme.status.DELIVERED.dot, fontWeight: "700", marginTop: 2 }}>
                      Live GPS: {Number(agentLocation.latitude).toFixed(4)},{" "}
                      {Number(agentLocation.longitude).toFixed(4)}
                    </Text>
                  )}
                </View>
              </View>
            ) : (
              <View
                style={[
                  styles.emptyPartnerBox,
                  { borderColor: theme.border, marginTop: 12 },
                ]}
              >
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                  Partner assignment is in progress...
                </Text>
              </View>
            )}

            {showLiveMap && (agentLocation || customerGps) && (
              <View
                style={[
                  styles.liveMapWrap,
                  { borderColor: theme.border, marginTop: 12 },
                ]}
              >
                <LeafletMapView
                  html={liveMapHtml}
                  height={230}
                  liveMessage={liveMapMessage}
                />
              </View>
            )}
          </View>

        <AiEtaCard
          theme={theme}
          orderId={order.id}
          status={order.status}
          title="Live AI Delivery ETA"
        />

        <View>
          <View style={styles.logsHeader}>
            <Text style={[styles.sectionTitle, { color: theme.textMuted, marginBottom: 0 }]}>
              TRACKING ACTIVITY LOGS
            </Text>
            {loadingDetail && <ActivityIndicator size="small" color={theme.primary} />}
          </View>

          {order.trackingHistory && order.trackingHistory.length > 0 ? (
            <View style={{ gap: 10, marginTop: 12 }}>
              {[...order.trackingHistory].reverse().map((log, idx) => (
                <View
                  key={log.id || idx}
                  style={[
                    styles.logRow,
                    idx < order.trackingHistory.length - 1 && {
                      borderBottomWidth: 1,
                      borderBottomColor: theme.border,
                      paddingBottom: 10,
                    },
                  ]}
                >
                  <Text style={[styles.logTime, { color: theme.textMuted }]}>
                    {new Date(log.createdAt).toLocaleString(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.logStatus, { color: theme.textPrimary }]}>
                      {log.status}
                    </Text>
                    {!!log.remarks && (
                      <Text style={[styles.logRemarks, { color: theme.textMuted }]}>
                        {log.remarks}
                      </Text>
                    )}
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 10 }}>
              No tracking logs found.
            </Text>
          )}
        </View>

        {order.status === "DELIVERED" && (
          <View style={{ borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 14, gap: 10 }}>
            <Text style={[styles.sectionTitle, { color: theme.textMuted, marginBottom: 0 }]}>
              DELIVERY RATING & FEEDBACK
            </Text>
            {order.customerRating != null ? (
              <View
                style={{
                  padding: 12,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: theme.border,
                  backgroundColor: theme.bgApp,
                  gap: 6,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      size={16}
                      color={star <= order.customerRating ? "#f59e0b" : theme.textMuted}
                      fill={star <= order.customerRating ? "#f59e0b" : "transparent"}
                    />
                  ))}
                  <Text style={{ fontSize: 12, fontWeight: "700", color: theme.textPrimary, marginLeft: 6 }}>
                    {order.customerRating}/5
                  </Text>
                </View>
                {!!order.customerFeedback && (
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    "{order.customerFeedback}"
                  </Text>
                )}
              </View>
            ) : (
              <View style={{ gap: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <TouchableOpacity key={star} onPress={() => setRatingDraft(star)}>
                      <Star
                        size={24}
                        color={star <= ratingDraft ? "#f59e0b" : theme.textMuted}
                        fill={star <= ratingDraft ? "#f59e0b" : "transparent"}
                      />
                    </TouchableOpacity>
                  ))}
                  <Text style={{ fontSize: 12, fontWeight: "700", color: theme.textPrimary, marginLeft: 4 }}>
                    {ratingDraft}/5
                  </Text>
                </View>
                <TextInput
                  style={{
                    borderWidth: 1,
                    borderColor: theme.border,
                    backgroundColor: theme.bgApp,
                    color: theme.textPrimary,
                    borderRadius: 6,
                    paddingHorizontal: 10,
                    paddingVertical: 8,
                    fontSize: 12,
                  }}
                  placeholder="Share delivery feedback (optional)"
                  placeholderTextColor={theme.textMuted}
                  value={feedbackDraft}
                  onChangeText={setFeedbackDraft}
                />
                <TouchableOpacity
                  disabled={submittingFeedback}
                  onPress={handleSubmitFeedback}
                  style={{
                    alignSelf: "flex-start",
                    backgroundColor: theme.primary,
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    borderRadius: 6,
                    opacity: submittingFeedback ? 0.6 : 1,
                  }}
                >
                  <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 12 }}>
                    {submittingFeedback ? "Submitting..." : "Submit Rating"}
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

function InfoRow({ label, value, valueColor, valueBold, theme }) {
  return (
    <View style={styles.infoRow}>
      <Text style={[styles.infoLabel, { color: theme.textMuted }]}>{label}</Text>
      <Text
        style={[
          styles.infoValue,
          {
            color: valueColor || theme.textPrimary,
            fontWeight: valueBold ? "800" : "500",
          },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  detailContainer: {
    gap: 18,
  },
  card: {
    padding: 18,
    borderRadius: 6,
    borderWidth: 1,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 16,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "800",
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.5,
    marginBottom: 14,
  },
  emptyBox: {
    paddingVertical: 32,
    alignItems: "center",
  },
  emptyText: {
    fontSize: 12,
  },
  list: {
    gap: 12,
  },
  listItem: {
    padding: 14,
    borderRadius: 4,
    borderWidth: 1,
    gap: 8,
  },
  listTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  orderNum: {
    fontSize: 13,
    fontWeight: "800",
  },
  routeText: {
    fontSize: 12,
    lineHeight: 17,
  },
  listBottom: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
  },
  dateText: {
    fontSize: 11,
  },
  trackBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
  },
  trackBtnText: {
    fontSize: 11,
    fontWeight: "700",
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 5,
    borderWidth: 1,
  },
  backBtnText: {
    fontSize: 12,
    fontWeight: "600",
  },
  timelineWrapper: {
    flexDirection: "row",
    alignItems: "flex-start",
    position: "relative",
    minWidth: 540,
    paddingTop: 4,
    paddingBottom: 8,
  },
  trackLineBg: {
    position: "absolute",
    top: 22,
    left: "8%",
    right: "8%",
    height: 4,
    zIndex: 1,
  },
  trackLineFill: {
    position: "absolute",
    top: 22,
    left: "8%",
    height: 4,
    zIndex: 2,
  },
  stepCol: {
    width: 90,
    alignItems: "center",
    zIndex: 3,
  },
  stepNode: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  stepLabel: {
    marginTop: 10,
    fontSize: 11,
    textAlign: "center",
    lineHeight: 14,
  },
  currentBadge: {
    marginTop: 4,
    fontSize: 9,
    fontWeight: "800",
    textAlign: "center",
  },
  infoTable: {
    gap: 10,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  infoLabel: {
    width: 122,
    fontSize: 12,
    fontWeight: "700",
  },
  infoValue: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  paymentBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  partnerBox: {
    padding: 12,
    borderRadius: 4,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  partnerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  partnerName: {
    fontSize: 13,
    fontWeight: "800",
  },
  partnerMeta: {
    fontSize: 11,
  },
  partnerHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  miniGpsBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    borderWidth: 1,
  },
  liveMapWrap: {
    borderRadius: 6,
    borderWidth: 1,
    overflow: "hidden",
  },
  emptyPartnerBox: {
    padding: 14,
    borderRadius: 4,
    borderWidth: 1,
    borderStyle: "dashed",
    alignItems: "center",
  },
  logsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  logRow: {
    flexDirection: "row",
    gap: 10,
  },
  logTime: {
    width: 100,
    fontSize: 11,
  },
  logStatus: {
    fontSize: 12,
    fontWeight: "700",
  },
  logRemarks: {
    fontSize: 11,
    marginTop: 2,
  },
});
