"use client";

import { MapContainer, TileLayer, CircleMarker, Tooltip, Polyline, useMapEvents } from "react-leaflet";
import type { Sensor } from "@/lib/types";

// The challenge works in a local East/North metre grid centred on geo_origin.
// For display we convert metres -> approximate lat/lon around the origin so the
// sensors and the candidate fix land on a real slippy map. The PUZZLE is still
// solved in metres (the inputs/answers are metres); this is purely visual.
function metresToLatLon(
  origin: { lat: number; lon: number },
  x: number,
  y: number,
): [number, number] {
  const dLat = y / 111_320;
  const dLon = x / (111_320 * Math.cos((origin.lat * Math.PI) / 180));
  return [origin.lat + dLat, origin.lon + dLon];
}

function ClickToFix({
  origin,
  onPick,
}: {
  origin: { lat: number; lon: number };
  onPick: (x: number, y: number) => void;
}) {
  useMapEvents({
    click(e) {
      const dLat = e.latlng.lat - origin.lat;
      const dLon = e.latlng.lng - origin.lon;
      const y = dLat * 111_320;
      const x = dLon * 111_320 * Math.cos((origin.lat * Math.PI) / 180);
      onPick(Math.round(x * 10) / 10, Math.round(y * 10) / 10);
    },
  });
  return null;
}

export default function MapView({
  origin,
  sensors,
  tdoaNs,
  fix,
  onPick,
}: {
  origin: { lat: number; lon: number };
  sensors: Sensor[];
  tdoaNs: number[];
  fix: { x: number; y: number } | null;
  onPick: (x: number, y: number) => void;
}) {
  const center = metresToLatLon(origin, 0, 0);
  const fixLL = fix ? metresToLatLon(origin, fix.x, fix.y) : null;

  return (
    <MapContainer center={center} zoom={11} style={{ height: "100%", width: "100%" }} scrollWheelZoom>
      <TileLayer
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; OpenStreetMap'
      />
      <ClickToFix origin={origin} onPick={onPick} />

      {sensors.map((s, i) => {
        const ll = metresToLatLon(origin, s.x, s.y);
        return (
          <CircleMarker
            key={s.id}
            center={ll}
            radius={8}
            pathOptions={{ color: "#58e7ff", fillColor: "#58e7ff", fillOpacity: 0.6, weight: 2 }}
          >
            <Tooltip permanent direction="top" offset={[0, -6]}>
              <span style={{ fontFamily: "var(--font-mono)" }}>
                {s.id} · TDOA {tdoaNs[i].toFixed(1)} ns
              </span>
            </Tooltip>
          </CircleMarker>
        );
      })}

      {/* lines from reference sensor S0 to the others, for geometry intuition */}
      {sensors.slice(1).map((s) => (
        <Polyline
          key={`l-${s.id}`}
          positions={[metresToLatLon(origin, sensors[0].x, sensors[0].y), metresToLatLon(origin, s.x, s.y)]}
          pathOptions={{ color: "rgba(88,231,255,0.18)", weight: 1, dashArray: "4 6" }}
        />
      ))}

      {fixLL && (
        <CircleMarker
          center={fixLL}
          radius={10}
          pathOptions={{ color: "#ffb547", fillColor: "#ffb547", fillOpacity: 0.5, weight: 2 }}
        >
          <Tooltip permanent direction="bottom" offset={[0, 6]}>
            <span style={{ fontFamily: "var(--font-mono)" }}>
              YOUR FIX · {fix!.x.toFixed(0)}, {fix!.y.toFixed(0)} m
            </span>
          </Tooltip>
        </CircleMarker>
      )}
    </MapContainer>
  );
}
