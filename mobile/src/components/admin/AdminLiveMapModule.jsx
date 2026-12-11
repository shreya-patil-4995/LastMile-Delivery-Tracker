import React, { useEffect, useMemo, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { MapPin, Truck, User } from "lucide-react-native";
import { api } from "../../utils/api";
import LeafletMapView from "../LeafletMapView";

function hasCoords(lat, lng) {
  if (lat === null || lat === undefined || lng === null || lng === undefined) return false;
  const la = Number(lat);
  const ln = Number(lng);
  return Number.isFinite(la) && Number.isFinite(ln) && !(la === 0 && ln === 0);
}

function freshLocation(location) {
  if (!location?.lastSeen) return false;
  return Date.now() - new Date(location.lastSeen).getTime() < 2 * 60 * 1000;
}

function buildAdminLiveMapHtml({ agents, pickups, drops, geoapifyKey }) {
  const safePoints = JSON.stringify({ agents, pickups, drops });
  const tileUrl = geoapifyKey
    ? `https://maps.geoapify.com/v1/tile/positron/{z}/{x}/{y}.png?apiKey=${geoapifyKey}`
    : "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png";

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
        <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
        <style>
          html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #f8fafc; }
        </style>
      </head>
      <body>
        <div id="map"></div>
        <script>
          const data = ${safePoints};
          const map = L.map("map", { zoomControl: true }).setView([18.5204, 73.8567], 12);
          L.tileLayer("${tileUrl}", { maxZoom: 18 }).addTo(map);
          const group = L.layerGroup().addTo(map);
          const bounds = [];

          function pin(color, label) {
            return L.divIcon({
              className: "",
              html: '<div style="background:' + color + ';color:#fff;border:2px solid #fff;min-width:18px;height:18px;border-radius:9px;padding:0 4px;font-size:10px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.35)">' + label + '</div>',
              iconSize: [22, 18],
              iconAnchor: [11, 9]
            });
          }

          function add(lat, lng, icon, popup) {
            L.marker([Number(lat), Number(lng)], { icon }).bindPopup(popup).addTo(group);
            bounds.push([Number(lat), Number(lng)]);
          }

          data.pickups.forEach((p) => add(p.lat, p.lng, pin("#10b981", "P"), "<strong>Pickup</strong><br/>" + p.label));
          data.drops.forEach((d) => add(d.lat, d.lng, pin("#ef4444", "D"), "<strong>Drop</strong><br/>" + d.label));
          data.agents.forEach((a) => add(a.lat, a.lng, pin(a.online ? "#2563eb" : "#a1a1aa", "A"), "<strong>" + a.label + "</strong><br/>" + (a.online ? "Active" : "Last known location")));

          data.pickups.forEach((p) => {
            const d = data.drops.find((item) => item.pairId === p.pairId);
            if (!d) return;
            L.polyline([[Number(p.lat), Number(p.lng)], [Number(d.lat), Number(d.lng)]], {
              color: "#3b82f6",
              weight: 3,
              opacity: 0.75,
              dashArray: "6, 6"
            }).addTo(group);
          });

          if (bounds.length === 1) map.setView(bounds[0], 14);
          else if (bounds.length > 1) map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
        </script>
      </body>
    </html>
  `;
}

export default function AdminLiveMapModule({ theme }) {
  const [agents, setAgents] = useState([]);
  const [orders, setOrders] = useState([]);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [geoapifyKey, setGeoapifyKey] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api
      .getConfig()
      .then((res) => {
        if (!cancelled && res.success && res.geoapifyApiKey) {
          setGeoapifyKey(res.geoapifyApiKey);
        }
      })
      .catch(() => {});

    async function load() {
      try {
        const res = await api.getLiveMap();
        if (cancelled || !res.success) return;
        setAgents(res.data.agents || []);
        setOrders(res.data.orders || []);
        setError("");
      } catch (err) {
        if (!cancelled) setError(err.message || "Could not load live map.");
      }
    }

    load();
    const timer = setInterval(load, 8000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const visibleOrders = selectedOrderId
    ? orders.filter((order) => order.id === selectedOrderId)
    : orders;

  const mapAgents = useMemo(
    () =>
      agents
        .filter((a) => hasCoords(a.agentProfile?.location?.latitude, a.agentProfile?.location?.longitude))
        .map((a) => ({
          id: a.id,
          lat: a.agentProfile.location.latitude,
          lng: a.agentProfile.location.longitude,
          label: `${a.firstName} ${a.lastName}`,
          online: !!a.agentProfile?.availability && freshLocation(a.agentProfile.location),
        })),
    [agents]
  );

  const pickups = useMemo(
    () =>
      visibleOrders
        .filter((o) => hasCoords(o.pickupLat, o.pickupLng))
        .map((o) => ({
          pairId: o.id,
          lat: o.pickupLat,
          lng: o.pickupLng,
          label: `#${o.orderNumber} · ${o.pickupAddressLine}`,
        })),
    [visibleOrders]
  );

  const drops = useMemo(
    () =>
      visibleOrders
        .filter((o) => hasCoords(o.dropLat, o.dropLng))
        .map((o) => ({
          pairId: o.id,
          lat: o.dropLat,
          lng: o.dropLng,
          label: `#${o.orderNumber} · ${o.dropAddressLine}`,
        })),
    [visibleOrders]
  );

  const mapHtml = useMemo(
    () => buildAdminLiveMapHtml({ agents: mapAgents, pickups, drops, geoapifyKey }),
    [mapAgents, pickups, drops, geoapifyKey]
  );

  const activeAgents = agents.filter((a) => a.agentProfile?.availability);

  return (
    <View style={{ gap: 14 }}>
      <View>
        <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>Live Map</Text>
        <Text style={[styles.pageSub, { color: theme.textMuted }]}>
          Active delivery agents and open shipment pickup/drop routes.
        </Text>
      </View>

      {!!error && (
        <View style={styles.errBox}>
          <Text style={{ color: "#b91c1c", fontSize: 12, fontWeight: "600" }}>{error}</Text>
        </View>
      )}

      <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border, overflow: "hidden" }]}>
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <MapPin size={12} color="#2563eb" />
            <Text style={{ fontSize: 11, fontWeight: "700", color: theme.textMuted }}>Agent</Text>
          </View>
          <View style={styles.legendItem}>
            <MapPin size={12} color="#10b981" />
            <Text style={{ fontSize: 11, fontWeight: "700", color: theme.textMuted }}>Pickup</Text>
          </View>
          <View style={styles.legendItem}>
            <MapPin size={12} color="#ef4444" />
            <Text style={{ fontSize: 11, fontWeight: "700", color: theme.textMuted }}>Customer drop</Text>
          </View>
        </View>
        <LeafletMapView html={mapHtml} height={320} />
      </View>

      <View style={[styles.card, styles.padCard, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
        <View style={styles.sectionHeader}>
          <Truck size={14} color={theme.primary} />
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
            Agents ({activeAgents.length} active)
          </Text>
        </View>
        <View style={{ gap: 8 }}>
          {agents.map((a) => {
            const online = !!a.agentProfile?.availability;
            const located = freshLocation(a.agentProfile?.location);
            return (
              <View key={a.id} style={[styles.listRow, { borderColor: theme.border, backgroundColor: theme.bgApp }]}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: theme.textPrimary }}>
                  {a.firstName} {a.lastName}
                </Text>
                <Text style={{ fontSize: 11, color: online ? "#15803d" : theme.textMuted }}>
                  {online ? (located ? "Active · location on" : "Active · waiting for GPS") : "Offline"}
                </Text>
              </View>
            );
          })}
        </View>
      </View>

      <View style={[styles.card, styles.padCard, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
        <View style={styles.rowBetween}>
          <View style={styles.sectionHeader}>
            <User size={14} color={theme.primary} />
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              Open Shipments ({orders.length})
            </Text>
          </View>
          {selectedOrderId && (
            <TouchableOpacity
              onPress={() => setSelectedOrderId(null)}
              style={[styles.showAllBtn, { borderColor: theme.border, backgroundColor: theme.bgApp }]}
            >
              <Text style={{ fontSize: 11, fontWeight: "700", color: theme.primary }}>Show all</Text>
            </TouchableOpacity>
          )}
        </View>
        <View style={{ gap: 8 }}>
          {orders.length === 0 ? (
            <Text style={{ fontSize: 12, color: theme.textMuted }}>No open shipments.</Text>
          ) : (
            orders.map((order) => (
              <TouchableOpacity
                key={order.id}
                onPress={() => setSelectedOrderId(order.id)}
                style={[
                  styles.listRow,
                  {
                    borderColor: selectedOrderId === order.id ? theme.primary : theme.border,
                    backgroundColor: theme.bgApp,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, fontWeight: "800", color: theme.textPrimary }}>
                  #{order.orderNumber} · {order.status}
                </Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                  {order.customer?.firstName} {order.customer?.lastName} — {order.dropAddressLine}
                </Text>
              </TouchableOpacity>
            ))
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pageTitle: { fontSize: 22, fontWeight: "800", letterSpacing: -0.5 },
  pageSub: { fontSize: 12, marginTop: 2 },
  errBox: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "rgba(239,68,68,0.08)",
  },
  card: { borderRadius: 10, borderWidth: 1 },
  padCard: { padding: 14, gap: 10 },
  legendRow: { flexDirection: "row", gap: 14, paddingHorizontal: 12, paddingVertical: 8 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: "800" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  showAllBtn: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1 },
  listRow: { padding: 10, borderRadius: 8, borderWidth: 1, gap: 2 },
});
