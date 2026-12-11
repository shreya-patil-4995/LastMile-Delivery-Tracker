import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { createTileLayer } from "../utils/mapTiles";

export function hasCoords(lat, lng) {
  if (lat === null || lat === undefined || lng === null || lng === undefined) return false;
  const la = Number(lat);
  const ln = Number(lng);
  return Number.isFinite(la) && Number.isFinite(ln) && !(la === 0 && ln === 0);
}

function pin(color, label) {
  return L.divIcon({
    className: "",
    html: `<div style="background:${color};color:#fff;border:2px solid #fff;min-width:18px;height:18px;border-radius:9px;padding:0 4px;font-size:10px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.35)">${label}</div>`,
    iconSize: [22, 18],
    iconAnchor: [11, 9],
  });
}

export default function LiveRouteMap({
  mapId,
  height = 460,
  theme = "positron",
  agents = [],
  pickups = [],
  drops = [],
  self = null,
  fitKey = "default",
}) {
  const mapRef = useRef(null);
  const layersRef = useRef(null);
  const lastFitRef = useRef("");

  useEffect(() => {
    const container = document.getElementById(mapId);
    if (!container || mapRef.current) return;

    const map = L.map(mapId, { zoomControl: true, scrollWheelZoom: true }).setView([18.5204, 73.8567], 12);
    createTileLayer(L, theme).addTo(map);
    layersRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
  }, [mapId, theme]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layersRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const bounds = [];

    const add = (lat, lng, icon, popup) => {
      if (!hasCoords(lat, lng)) return;
      L.marker([Number(lat), Number(lng)], { icon }).bindPopup(popup).addTo(group);
      bounds.push([Number(lat), Number(lng)]);
    };

    pickups.forEach((point) => {
      add(point.lat, point.lng, pin("#10b981", "P"), `<strong>Pickup</strong><br/>${point.label || ""}`);
    });
    drops.forEach((point) => {
      add(point.lat, point.lng, pin("#ef4444", "D"), `<strong>Drop</strong><br/>${point.label || ""}`);
    });
    agents.forEach((point) => {
      add(
        point.lat,
        point.lng,
        pin(point.online ? "#2563eb" : "#a1a1aa", "A"),
        `<strong>${point.label || "Agent"}</strong><br/>${point.online ? "Active" : "Last known location"}`
      );
    });
    if (self) {
      add(self.lat, self.lng, pin("#18181b", "You"), `<strong>${self.label || "Your location"}</strong>`);
    }

    pickups.forEach((pickup) => {
      const drop = drops.find((item) => item.pairId && item.pairId === pickup.pairId);
      if (!drop || !hasCoords(pickup.lat, pickup.lng) || !hasCoords(drop.lat, drop.lng)) return;
      L.polyline(
        [
          [Number(pickup.lat), Number(pickup.lng)],
          [Number(drop.lat), Number(drop.lng)],
        ],
        { color: "#3b82f6", weight: 3, opacity: 0.75, dashArray: "6, 6" }
      ).addTo(group);
    });

    if (bounds.length && lastFitRef.current !== fitKey) {
      lastFitRef.current = fitKey;
      if (bounds.length === 1) map.setView(bounds[0], 14);
      else map.fitBounds(bounds, { padding: [48, 48], maxZoom: 15 });
    }
  }, [agents, pickups, drops, self, fitKey]);

  return (
    <div
      id={mapId}
      style={{ width: "100%", height, zIndex: 1, background: "var(--bg-app)" }}
    />
  );
}
