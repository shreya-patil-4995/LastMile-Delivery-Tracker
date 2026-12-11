import { useEffect, useMemo, useState } from "react";
import { MapPin, Truck, User } from "lucide-react";
import { api } from "../utils/api";
import LiveRouteMap, { hasCoords } from "../components/LiveRouteMap";

function freshLocation(location) {
  if (!location?.lastSeen) return false;
  return Date.now() - new Date(location.lastSeen).getTime() < 2 * 60 * 1000;
}

export default function LiveMapModule() {
  const [agents, setAgents] = useState([]);
  const [orders, setOrders] = useState([]);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await api.getLiveMap();
        if (cancelled || !res.success) return;
        setAgents(res.data.agents || []);
        setOrders(res.data.orders || []);
        setError("");
      } catch (err) {
        if (!cancelled) setError(err.message || "Could not load the live map.");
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
        .filter((agent) => hasCoords(agent.agentProfile?.location?.latitude, agent.agentProfile?.location?.longitude))
        .map((agent) => ({
          id: agent.id,
          lat: agent.agentProfile.location.latitude,
          lng: agent.agentProfile.location.longitude,
          label: `${agent.firstName} ${agent.lastName}`,
          online: !!agent.agentProfile?.availability && freshLocation(agent.agentProfile.location),
        })),
    [agents]
  );

  const pickups = useMemo(
    () =>
      visibleOrders
        .filter((order) => hasCoords(order.pickupLat, order.pickupLng))
        .map((order) => ({
          pairId: order.id,
          lat: order.pickupLat,
          lng: order.pickupLng,
          label: `#${order.orderNumber} · ${order.pickupAddressLine}`,
        })),
    [visibleOrders]
  );

  const drops = useMemo(
    () =>
      visibleOrders
        .filter((order) => hasCoords(order.dropLat, order.dropLng))
        .map((order) => ({
          pairId: order.id,
          lat: order.dropLat,
          lng: order.dropLng,
          label: `#${order.orderNumber} · ${order.customer?.firstName || "Customer"} ${order.customer?.lastName || ""} · ${order.dropAddressLine}`,
        })),
    [visibleOrders]
  );

  const activeAgents = agents.filter((agent) => agent.agentProfile?.availability);

  return (
    <div className="fade-in" style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
      <div>
        <h1 className="page-title" style={{ marginBottom: "6px" }}>Live Map</h1>
        <p className="page-subtitle">
          Agents share their live location. Customer pins are the drop address of each open shipment.
        </p>
      </div>

      {error && (
        <div style={{ padding: "12px 14px", border: "1px solid #fecaca", borderRadius: "8px", color: "#b91c1c", fontSize: "0.85rem" }}>
          {error}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "280px 1fr", gap: "16px", alignItems: "start" }}>
        <div className="table-card" style={{ padding: "14px", border: "1px solid var(--border)", borderRadius: "var(--radius-md)", background: "var(--bg-card)", display: "flex", flexDirection: "column", gap: "14px" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.75rem", fontWeight: 800, marginBottom: "8px" }}>
              <Truck size={14} /> Agents ({activeAgents.length} active)
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "220px", overflow: "auto" }}>
              {agents.length === 0 && <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>No agents yet.</div>}
              {agents.map((agent) => {
                const online = !!agent.agentProfile?.availability;
                const located = freshLocation(agent.agentProfile?.location);
                return (
                  <div key={agent.id} style={{ fontSize: "0.75rem", padding: "8px", border: "1px solid var(--border)", borderRadius: "8px" }}>
                    <strong>{agent.firstName} {agent.lastName}</strong>
                    <div style={{ color: online ? "#15803d" : "var(--text-muted)", marginTop: "2px" }}>
                      {online ? (located ? "Active · location on" : "Active · waiting for GPS") : "Offline"}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", fontSize: "0.75rem", fontWeight: 800, marginBottom: "8px" }}>
              <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <User size={14} /> Customer drops
              </span>
              {selectedOrderId && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedOrderId(null)} style={{ padding: "2px 8px", fontSize: "0.7rem" }}>
                  Show all
                </button>
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "280px", overflow: "auto" }}>
              {orders.length === 0 && <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>No open shipments.</div>}
              {orders.map((order) => (
                <button
                  key={order.id}
                  type="button"
                  onClick={() => setSelectedOrderId(order.id)}
                  style={{
                    textAlign: "left",
                    fontSize: "0.75rem",
                    padding: "8px",
                    border: "1px solid var(--border)",
                    borderRadius: "8px",
                    background: selectedOrderId === order.id ? "var(--bg-app)" : "transparent",
                    cursor: "pointer",
                    color: "inherit",
                  }}
                >
                  <strong>#{order.orderNumber}</strong>
                  <div style={{ marginTop: "2px" }}>
                    {order.customer?.firstName} {order.customer?.lastName} · {order.status}
                  </div>
                  <div style={{ color: "var(--text-muted)", marginTop: "2px" }}>{order.dropAddressLine}</div>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div style={{ border: "1px solid var(--border)", borderRadius: "var(--radius-md)", overflow: "hidden", background: "var(--bg-card)" }}>
          <div style={{ display: "flex", gap: "14px", alignItems: "center", padding: "10px 12px", fontSize: "0.72rem", fontWeight: 700, color: "var(--text-muted)" }}>
            <span style={{ display: "flex", alignItems: "center", gap: "4px" }}><MapPin size={12} color="#2563eb" /> Agent</span>
            <span style={{ display: "flex", alignItems: "center", gap: "4px" }}><MapPin size={12} color="#10b981" /> Pickup</span>
            <span style={{ display: "flex", alignItems: "center", gap: "4px" }}><MapPin size={12} color="#ef4444" /> Customer drop</span>
          </div>
          <LiveRouteMap
            mapId="admin-live-map"
            agents={mapAgents}
            pickups={pickups}
            drops={drops}
            height={560}
            fitKey={`${selectedOrderId || "all"}-${mapAgents.length}-${drops.length}`}
          />
        </div>
      </div>
    </div>
  );
}
