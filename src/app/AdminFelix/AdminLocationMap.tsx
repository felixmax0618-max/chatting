
"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";

type Location = {
  latitude: number | null;
  longitude: number | null;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  accuracy?: string | null;
  createdAt?: string;
};

type VisitorPoint = {
  id: string;
  displayName: string;
  user?: { id: string; username: string } | null;
  online: boolean;
  lastSeen?: string;
  locations?: Location[];
};

export default function AdminLocationMap({
  visitors,
}: {
  visitors: VisitorPoint[];
}) {
  const container = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const visitorsRef = useRef(visitors);
  visitorsRef.current = visitors;

  const [selected, setSelected] = useState<VisitorPoint | null>(null);
  const [mapReady, setMapReady] = useState(false);

  function latestLocation(visitor: VisitorPoint) {
    return visitor.locations?.find(
      (loc) =>
        typeof loc.latitude === "number" &&
        typeof loc.longitude === "number" &&
        Number.isFinite(loc.latitude) &&
        Number.isFinite(loc.longitude) &&
        loc.latitude >= -90 &&
        loc.latitude <= 90 &&
        loc.longitude >= -180 &&
        loc.longitude <= 180
    );
  }

  useEffect(() => {
    if (!container.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: container.current,
      style: "https://tiles.openfreemap.org/styles/liberty",
      center: [-98.5, 39.8],
      zoom: 2.4,
      renderWorldCopies: false,
      minZoom: 1.5,
      maxZoom: 19,
      attributionControl: {},
    });

    mapRef.current = map;

    map.addControl(
      new maplibregl.NavigationControl({
        visualizePitch: true,
      }),
      "top-right"
    );

    map.on("load", () => {
      map.setProjection({ type: "globe" });
      map.setRenderWorldCopies(false);
      setMapReady(true);
    });

    return () => {
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current.clear();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const activeIds = new Set<string>();

    visitors.forEach((visitor) => {
      const loc = latestLocation(visitor);
      if (!loc) return;

      activeIds.add(visitor.id);

      let marker = markersRef.current.get(visitor.id);

      if (!marker) {
        const element = document.createElement("div");
        element.style.position = "relative";
        element.style.width = "22px";
        element.style.height = "22px";
        element.style.cursor = "pointer";

        const pin = document.createElement("span");
        pin.style.position = "absolute";
        pin.style.left = "0";
        pin.style.bottom = "0";
        pin.style.width = "22px";
        pin.style.height = "22px";
        pin.style.borderRadius = "50% 50% 50% 0";
        pin.style.transform = "rotate(-45deg)";
        pin.style.border = "3px solid white";
        pin.style.boxShadow = "0 2px 12px #0009";

        const label = document.createElement("span");
        label.style.position = "absolute";
        label.style.left = "28px";
        label.style.top = "-5px";
        label.style.padding = "3px 7px";
        label.style.borderRadius = "5px";
        label.style.background = "#101a2a";
        label.style.border = "1px solid #52627a";
        label.style.color = "white";
        label.style.fontSize = "11px";
        label.style.fontWeight = "700";
        label.style.whiteSpace = "nowrap";
        label.style.pointerEvents = "none";
        label.textContent = visitor.user?.username || visitor.displayName;

        element.append(pin, label);
        element.title = visitor.user?.username || visitor.displayName;

        marker = new maplibregl.Marker({
          element,
          anchor: "bottom",
        })
          .setLngLat([loc.longitude!, loc.latitude!])
          .addTo(map);

        element.addEventListener("click", (event) => {
          event.stopPropagation();

          const currentVisitor = visitorsRef.current.find(
            (item) => item.id === visitor.id
          );

          if (currentVisitor) {
            setSelected(currentVisitor);
          }
        });

        markersRef.current.set(visitor.id, marker);
      }

      marker.setLngLat([loc.longitude!, loc.latitude!]);

      const element = marker.getElement();
      const pin = element.querySelector("span");
      const label = element.querySelectorAll("span")[1];
      if (pin) {
        (pin as HTMLElement).style.backgroundColor = visitor.online
          ? "#16c784"
          : "#8793a8";
      }
      if (label) {
        label.textContent = visitor.user?.username || visitor.displayName;
      }
      element.title = `${visitor.user?.username || visitor.displayName} - ${
        visitor.online ? "Online" : "Offline"
      }`;
    });

    markersRef.current.forEach((marker, id) => {
      if (!activeIds.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    });

    setSelected((current) => {
      if (!current) return null;
      return visitors.find((item) => item.id === current.id) || null;
    });
  }, [visitors, mapReady]);

  function focusVisitor(visitor: VisitorPoint) {
    const loc = latestLocation(visitor);
    const map = mapRef.current;

    setSelected(visitor);

    if (!loc || !map) return;

    map.flyTo({
      center: [loc.longitude!, loc.latitude!],
      zoom: Math.max(map.getZoom(), 8),
      speed: 1.2,
      essential: true,
    });
  }

  return (
    <section className="mapBlock">
      <div className="mapCaption">
        <b>Visitor Globe</b>
        <span>
          Drag to rotate · Scroll to zoom · Green: Online · Gray: Offline
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) 300px",
          gap: "16px",
          alignItems: "stretch",
        }}
      >
        <div
          ref={container}
          className="adminMap"
          style={{
            minHeight: "520px",
            width: "100%",
            overflow: "hidden",
            borderRadius: "14px",
          }}
        />

        <aside
          style={{
            background: "#101a2a",
            color: "#fff",
            border: "1px solid #26364b",
            borderRadius: "14px",
            padding: "18px",
            minHeight: "300px",
            maxHeight: "520px",
            overflowY: "auto",
          }}
        >
          {selected ? (
            <>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <h3 style={{ margin: 0 }}>Visitor Details</h3>
                <button
                  onClick={() => setSelected(null)}
                  style={{
                    background: "transparent",
                    color: "#fff",
                    border: 0,
                    cursor: "pointer",
                    fontSize: "20px",
                  }}
                  aria-label="Close details"
                >
                  ×
                </button>
              </div>

              <h2 style={{ marginBottom: "8px" }}>
                {selected.user?.username || selected.displayName}
              </h2>

              <p>
                Status:{" "}
                <strong
                  style={{
                    color: selected.online ? "#16c784" : "#aab4c3",
                  }}
                >
                  {selected.online ? "Online" : "Offline"}
                </strong>
              </p>

              <p>
                Last seen:{" "}
                {selected.lastSeen
                  ? new Date(selected.lastSeen).toLocaleString()
                  : "Unavailable"}
              </p>

              <hr style={{ borderColor: "#34445a" }} />

              <h4>Location History</h4>

              {selected.locations?.length ? (
                selected.locations.map((loc, index) => (
                  <div
                    key={`${selected.id}-${index}`}
                    style={{
                      padding: "10px 0",
                      borderBottom: "1px solid #34445a",
                      fontSize: "13px",
                    }}
                  >
                    <strong>
                      {[loc.city, loc.region, loc.country]
                        .filter(Boolean)
                        .join(", ") || "Unknown location"}
                    </strong>

                    <p style={{ margin: "5px 0", color: "#aab4c3" }}>
                      Coordinates:{" "}
                      {typeof loc.latitude === "number" &&
                      typeof loc.longitude === "number"
                        ? `${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}`
                        : "Unavailable"}
                    </p>

                    <p style={{ margin: 0, color: "#aab4c3" }}>
                      {loc.createdAt
                        ? new Date(loc.createdAt).toLocaleString()
                        : "Date unavailable"}
                    </p>
                  </div>
                ))
              ) : (
                <p>No location history available.</p>
              )}

              <p
                style={{
                  color: "#aab4c3",
                  fontSize: "12px",
                  marginTop: "14px",
                }}
              >
                Locations are approximate IP-based estimates, not GPS
                positions.
              </p>
            </>
          ) : (
            <>
              <h3>Visitor Details</h3>
              <p style={{ color: "#aab4c3" }}>
                Select a location pin on the map or a visitor below.
              </p>
            </>
          )}
        </aside>
      </div>

      <div
        style={{
          marginTop: "16px",
          background: "#101a2a",
          border: "1px solid #26364b",
          borderRadius: "14px",
          padding: "16px",
        }}
      >
        <h3 style={{ color: "#fff", marginTop: 0 }}>
          Visitors ({visitors.length})
        </h3>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
            gap: "8px",
          }}
        >
          {visitors.map((visitor) => {
            const loc = latestLocation(visitor);

            return (
              <button
                key={visitor.id}
                onClick={() => focusVisitor(visitor)}
                style={{
                  textAlign: "left",
                  padding: "10px",
                  borderRadius: "9px",
                  border: "1px solid #34445a",
                  background: "#172438",
                  color: "#fff",
                  cursor: "pointer",
                  opacity: 1,
                }}
              >
                <span
                  style={{
                    display: "inline-block",
                    width: "9px",
                    height: "9px",
                    borderRadius: "50%",
                    marginRight: "7px",
                    background: visitor.online ? "#16c784" : "#8793a8",
                  }}
                />
                {visitor.user?.username || visitor.displayName}
                <small
                  style={{
                    display: "block",
                    color: "#aab4c3",
                    marginTop: "5px",
                  }}
                >
                  {loc
                    ? [loc.city, loc.country].filter(Boolean).join(", ")
                    : "No location recorded"}
                </small>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
