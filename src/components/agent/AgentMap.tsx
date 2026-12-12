"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import type { AgentListing } from "@/lib/agent";
import { photo, sizeLabel } from "@/lib/agent";
import { API_URL } from "@/lib/api";

// A web port of the app's SellerPropertiesMap + SellerListingsMapScreen
// (terra-land lib/widgets/seller_properties_map.dart, map_price_pin.dart,
// reach_map_overlay.dart). Keep the numbers in step with those files.

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";
const STYLE = "mapbox://styles/mapbox/satellite-streets-v12";
const SRC = "terra-seller-props-src";
const CLUSTER = "terra-seller-props-cluster";
const CLUSTER_COUNT = "terra-seller-props-cluster-count";
const IDLE = "terra-seller-props-pins-idle";
const SEL = "terra-seller-props-pins-sel";
const REACH = "terra-reach";
const PIN_INK = "#0B3D2E"; // AppTheme.mapPinInk
const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";
const EASE_IN = "cubic-bezier(0.7, 0, 0.84, 0)";

// MapPricePin geometry.
const DPR = 3,
  R = 11,
  BODY_H = 33,
  TAIL_H = 7,
  TAIL_HALF = 6,
  BASE_W = 54,
  BORDER = 1.25;
const IMAGE_H = TAIL_H + BODY_H + TAIL_H;
const TEXT_STOPS = [11, 13, 14, 15, 17, 17];

const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Landmark = {
  name?: string;
  latitude: number;
  longitude: number;
  drive_seconds?: number;
  straight_meters?: number;
  route_geojson?: GeoJSON.LineString;
};

const hasPoint = (l: AgentListing) =>
  Number.isFinite(l.latitude) &&
  Number.isFinite(l.longitude) &&
  !(l.latitude === 0 && l.longitude === 0);

/** SellerPropertiesMap.busiestArea: the largest group of plots within
 *  `radius` degrees (~55 km, about a city) of one plot, so a two-city
 *  agent's header frames the city with more plots, not the empty middle. */
// ponytail: O(n²), fine to a few thousand pins; grid-bucket if ever more.
export function busiestArea(points: AgentListing[], radius = 0.5) {
  let best: AgentListing[] = [];
  for (const p of points) {
    const near = points.filter(
      (q) =>
        Math.abs(q.longitude - p.longitude) <= radius &&
        Math.abs(q.latitude - p.latitude) <= radius,
    );
    if (near.length > best.length) best = near;
  }
  return best;
}

/** The app's _initialCamera: bounding-box centre, zoom stepped by span,
 *  with an optional floor (the header passes 9). */
function camera(all: AgentListing[], floor?: number) {
  // The header (with a floor) frames the busiest area; the full map, all.
  const points = floor != null ? busiestArea(all) : all;
  if (!points.length)
    return { center: [8.68, 9.08] as [number, number], zoom: 5.5 };
  const lngs = points.map((p) => p.longitude),
    lats = points.map((p) => p.latitude);
  const [minLng, maxLng, minLat, maxLat] = [
    Math.min(...lngs),
    Math.max(...lngs),
    Math.min(...lats),
    Math.max(...lats),
  ];
  const span = Math.max(maxLng - minLng, maxLat - minLat);
  let zoom =
    span <= 0
      ? 14
      : span < 0.02
        ? 13
        : span < 0.1
          ? 11
          : span < 0.5
            ? 9.5
            : span < 2
              ? 7.5
              : 5.5;
  if (floor != null && zoom < floor) zoom = floor;
  return {
    center: [(minLng + maxLng) / 2, (minLat + maxLat) / 2] as [number, number],
    zoom,
  };
}

/** renderPricePinBitmap: the 9-patch pill-with-tail, background only. */
function pinImage(fill: string, border: string) {
  const c = document.createElement("canvas");
  c.width = BASE_W * DPR;
  c.height = IMAGE_H * DPR;
  const g = c.getContext("2d")!;
  g.scale(DPR, DPR);
  const inset = BORDER / 2;
  const top = IMAGE_H - (BODY_H + TAIL_H);
  g.translate(inset, top + inset);
  const w = BASE_W - inset * 2,
    total = BODY_H + TAIL_H - inset * 2,
    bodyH = total - TAIL_H,
    cx = w / 2;
  const body = new Path2D();
  body.roundRect(0, 0, w, bodyH, R);
  const tail = new Path2D();
  tail.moveTo(cx - TAIL_HALF, bodyH - 1);
  tail.lineTo(cx, total);
  tail.lineTo(cx + TAIL_HALF, bodyH - 1);
  tail.closePath();
  g.fillStyle = fill;
  g.strokeStyle = border;
  g.lineWidth = BORDER;
  g.fill(body);
  g.fill(tail);
  g.stroke(body);
  g.stroke(tail);
  g.fill(tail); // covers the seam, so only the union's outline shows
  const mid = BASE_W / 2;
  return {
    data: g.getImageData(0, 0, c.width, c.height),
    options: {
      pixelRatio: DPR,
      stretchX: [
        [R * DPR, (mid - TAIL_HALF) * DPR],
        [(mid + TAIL_HALF) * DPR, (BASE_W - R) * DPR],
      ] as [number, number][],
      stretchY: [[(top + R) * DPR, (top + BODY_H - R) * DPR]] as [
        number,
        number,
      ][],
      content: [R * DPR, 0, (BASE_W - R) * DPR, IMAGE_H * DPR] as [
        number,
        number,
        number,
        number,
      ],
    },
  };
}

const features = (
  points: AgentListing[],
  selected: string | null,
): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: points.map((l) => ({
    type: "Feature",
    geometry: { type: "Point", coordinates: [l.longitude, l.latitude] },
    properties: {
      id: l.id,
      selected: l.id === selected,
      priceLabel: l.price_label ?? "",
    },
  })),
});

const pinLayer = (
  id: string,
  image: string,
  selected: boolean,
): mapboxgl.SymbolLayerSpecification => ({
  id,
  type: "symbol",
  source: SRC,
  filter: [
    "all",
    ["!", ["has", "point_count"]],
    ["==", ["get", "selected"], selected],
  ],
  layout: {
    "icon-image": image,
    "icon-allow-overlap": true,
    "icon-ignore-placement": true,
    "icon-anchor": "bottom",
    "icon-text-fit": "width",
    "icon-text-fit-padding": [0, 2, 0, 2],
    "text-field": ["get", "priceLabel"],
    "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"],
    "text-size": ["interpolate", ["linear"], ["zoom"], ...TEXT_STOPS],
    "text-allow-overlap": true,
    "text-ignore-placement": true,
    "text-anchor": "center",
    "text-offset": [
      "interpolate",
      ["linear"],
      ["zoom"],
      ...[0, 2, 4].flatMap((i) => [
        TEXT_STOPS[i],
        ["literal", [0, -(IMAGE_H / 2) / TEXT_STOPS[i + 1]]],
      ]),
    ] as never,
  },
  paint: { "text-color": selected ? "#FFFFFF" : PIN_INK },
});

const activeExpr = (i: number, on: number, off: number) =>
  ["case", ["==", ["get", "idx"], i], on, off] as never;

/** The page header is the agent's listings on a live satellite map, pannable
 *  in place like the app's profile header. "View full map" grows it into the
 *  app's full-screen seller map: tap a pin for the floating card and the
 *  drive routes to nearby landmarks. */
export function AgentMap({
  listings,
  title,
  onAsk,
}: {
  listings: AgentListing[];
  title: string;
  onAsk: (id: string) => void;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const openRef = useRef(false);
  const expandRef = useRef<(focus?: string) => void>(() => {});
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(!TOKEN);
  const [selected, setSelected] = useState<string | null>(null);
  const [reach, setReach] = useState<Landmark[]>([]);
  const [reachIndex, setReachIndex] = useState(0);
  // Listings come from the server render and never change on the page.
  const [points] = useState(() => listings.filter(hasPoint));

  useEffect(() => {
    if (!TOKEN || !box.current || mapRef.current) return;
    mapboxgl.accessToken = TOKEN;
    const pts = points;
    const cam = camera(pts, 9);
    const map = new mapboxgl.Map({
      container: box.current,
      style: STYLE,
      center: cam.center,
      zoom: cam.zoom,
      minZoom: 3,
      maxZoom: 20,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      scrollZoom: false, // the page owns the wheel until the map is full screen
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(
      new mapboxgl.AttributionControl({ compact: true }),
      "bottom-right",
    );
    mapRef.current = map;

    map.on("style.load", () => {
      const idle = pinImage("#FFFFFF", "rgba(0,0,0,0.2)");
      const sel = pinImage(PIN_INK, "rgba(255,255,255,0.2)");
      map.addImage("terra-seller-prop-pin", idle.data, idle.options);
      map.addImage("terra-seller-prop-pin-sel", sel.data, sel.options);
      map.addSource(SRC, {
        type: "geojson",
        data: features(pts, null),
        cluster: true,
        clusterRadius: 60,
        clusterMaxZoom: 11,
      });
      // Reach web, beneath the clusters and pins.
      map.addSource(REACH, {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      const t = { duration: reducedMotion() ? 0 : 380, delay: 0 };
      map.addLayer({
        id: "terra-reach-casing",
        type: "line",
        source: REACH,
        filter: ["==", ["geometry-type"], "LineString"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#FFFFFF",
          "line-opacity": 0,
          "line-width": 7,
          "line-blur": 1,
          "line-opacity-transition": t,
        },
      });
      map.addLayer({
        id: "terra-reach-line",
        type: "line",
        source: REACH,
        filter: ["==", ["geometry-type"], "LineString"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#222222",
          "line-opacity": 0,
          "line-width": 3.5,
          "line-opacity-transition": t,
          "line-width-transition": t,
        },
      });
      map.addLayer({
        id: "terra-reach-dot",
        type: "circle",
        source: REACH,
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-color": "#FFFFFF",
          "circle-radius": 6,
          "circle-stroke-color": "#222222",
          "circle-stroke-width": 3,
          "circle-opacity": 0,
          "circle-stroke-opacity": 0,
          "circle-opacity-transition": t,
          "circle-stroke-opacity-transition": t,
          "circle-radius-transition": t,
        },
      });
      map.addLayer({
        id: CLUSTER,
        type: "circle",
        source: SRC,
        filter: ["has", "point_count"],
        paint: {
          "circle-color": "#090503",
          "circle-radius": [
            "step",
            ["get", "point_count"],
            14,
            25,
            18,
            100,
            22,
          ],
          "circle-stroke-color": "#FFFFFF",
          "circle-stroke-width": 1.5,
        },
      });
      map.addLayer({
        id: CLUSTER_COUNT,
        type: "symbol",
        source: SRC,
        filter: ["has", "point_count"],
        layout: {
          "text-field": ["get", "point_count_abbreviated"],
          "text-size": 13,
          "text-allow-overlap": true,
          "text-ignore-placement": true,
          "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
        },
        paint: { "text-color": "#FFFFFF" },
      });
      map.addLayer(pinLayer(IDLE, "terra-seller-prop-pin", false));
      map.addLayer(pinLayer(SEL, "terra-seller-prop-pin-sel", true));
      setReady(true);
    });

    const hitLayers = () => [CLUSTER, IDLE, SEL].filter((l) => map.getLayer(l));
    map.on("click", (e) => {
      const hits = map.queryRenderedFeatures(e.point, { layers: hitLayers() });
      const cluster = hits.find((f) => f.properties?.cluster);
      if (cluster) {
        const at = (cluster.geometry as GeoJSON.Point).coordinates as [
          number,
          number,
        ];
        (map.getSource(SRC) as mapboxgl.GeoJSONSource).getClusterExpansionZoom(
          cluster.properties!.cluster_id,
          (err, z) =>
            map.flyTo({
              center: at,
              zoom: err || z == null ? map.getZoom() + 1.5 : z,
              duration: reducedMotion() ? 0 : 500,
            }),
        );
        return;
      }
      const id = hits.find((f) => f.properties?.id)?.properties?.id as
        string | undefined;
      // Header: a pin opens the full map on that plot. Full screen: select / clear.
      if (!openRef.current) {
        if (id) expandRef.current(id);
        return;
      }
      setSelected(id ?? null);
    });
    map.on("mousemove", (e) => {
      map.getCanvas().style.cursor = map.queryRenderedFeatures(e.point, {
        layers: hitLayers(),
      }).length
        ? "pointer"
        : "";
    });

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(box.current);
    map.once("error", () => setFailed(true));
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [points]);

  // Selection: re-push the features (the app's two pin layers split on
  // `selected`), then fetch that plot's reach web.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource(SRC) as mapboxgl.GeoJSONSource).setData(
      features(points, selected),
    );
    if (!selected) return;
    const at = points.find((l) => l.id === selected);
    // Like the app's followSelection glide, plus a zoom-in so the drive
    // routes are visible, not a speck at country zoom.
    if (at && openRef.current) {
      map.easeTo({
        center: [at.longitude, at.latitude],
        zoom: Math.max(map.getZoom(), 10.5),
        duration: reducedMotion() ? 0 : 400,
      });
    }
    let live = true;
    fetch(`${API_URL}/v1/listings/${selected}/reach`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!live) return;
        setReach(
          ((d?.landmarks ?? []) as Landmark[]).filter(
            (m) =>
              Number.isFinite(m.latitude) &&
              Number.isFinite(m.longitude) &&
              (m.drive_seconds ?? 0) > 0,
          ),
        );
        setReachIndex(0);
      })
      .catch(() => {});
    return () => {
      live = false;
      setReach([]);
      setReachIndex(0);
    };
  }, [selected, ready, points]);

  // Draw the reach web from the selected pin, the active landmark highlighted.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const origin = points.find((l) => l.id === selected);
    const fc: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: [],
    };
    if (origin) {
      reach.forEach((lm, idx) => {
        const line =
          lm.route_geojson?.type === "LineString" &&
          lm.route_geojson.coordinates.length >= 2
            ? lm.route_geojson
            : ({
                type: "LineString",
                coordinates: [
                  [origin.longitude, origin.latitude],
                  [lm.longitude, lm.latitude],
                ],
              } as GeoJSON.LineString);
        fc.features.push({
          type: "Feature",
          geometry: line,
          properties: { idx },
        });
        fc.features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [lm.longitude, lm.latitude] },
          properties: { idx },
        });
      });
    }
    (map.getSource(REACH) as mapboxgl.GeoJSONSource).setData(fc);
    const show = fc.features.length > 0;
    const i = reachIndex;
    map.setPaintProperty(
      "terra-reach-line",
      "line-opacity",
      show ? activeExpr(i, 0.95, 0.3) : 0,
    );
    map.setPaintProperty(
      "terra-reach-line",
      "line-width",
      activeExpr(i, 3.4, 1.6),
    );
    map.setPaintProperty(
      "terra-reach-casing",
      "line-opacity",
      show ? activeExpr(i, 0.9, 0) : 0,
    );
    map.setPaintProperty(
      "terra-reach-dot",
      "circle-opacity",
      show ? activeExpr(i, 1, 0.55) : 0,
    );
    map.setPaintProperty(
      "terra-reach-dot",
      "circle-stroke-opacity",
      show ? activeExpr(i, 1, 0.55) : 0,
    );
    map.setPaintProperty(
      "terra-reach-dot",
      "circle-radius",
      activeExpr(i, 6.5, 4),
    );
  }, [reach, reachIndex, selected, ready, points]);

  // The app's cycle: step through each landmark once, every 2.8s.
  useEffect(() => {
    if (reach.length < 2 || reducedMotion()) return;
    let steps = 0;
    const t = setInterval(() => {
      setReachIndex((i) => (i + 1) % reach.length);
      if (++steps >= reach.length) clearInterval(t);
    }, 2800);
    return () => clearInterval(t);
  }, [reach]);

  // The header's rectangle, as a clip-path inset of the full-screen panel.
  const headerClip = () => {
    const r = slot.current!.getBoundingClientRect();
    return `inset(${r.top}px ${window.innerWidth - r.right}px ${window.innerHeight - r.bottom}px ${r.left}px round 0px)`;
  };

  const expand = (focus?: string) => {
    const from = headerClip();
    if (focus) setSelected(focus);
    setOpen(true);
    requestAnimationFrame(() => {
      if (reducedMotion()) {
        panel.current?.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 160,
          easing: "ease-out",
        });
        return;
      }
      panel.current?.animate(
        [{ clipPath: from }, { clipPath: "inset(0px 0px 0px 0px round 0px)" }],
        {
          duration: 460,
          easing: EASE_OUT,
        },
      );
    });
  };
  useEffect(() => {
    expandRef.current = expand;
  });

  const collapse = useCallback(() => {
    setSelected(null);
    const el = panel.current;
    if (!el || reducedMotion()) return setOpen(false);
    el.animate(
      [
        { clipPath: "inset(0px 0px 0px 0px round 0px)" },
        { clipPath: headerClip() },
      ],
      {
        duration: 300,
        easing: EASE_IN,
      },
    ).onfinish = () => setOpen(false);
  }, []);

  // The header frames with the 9 floor; the full map fits every pin (or
  // centres the plot a header pin was tapped on).
  useEffect(() => {
    openRef.current = open;
    const map = mapRef.current;
    if (!map) return;
    if (open) map.scrollZoom.enable();
    else map.scrollZoom.disable();
    document.body.style.overflow = open ? "hidden" : "";
    const focusId = selected;
    requestAnimationFrame(() => {
      map.resize();
      const focus = points.find((l) => l.id === focusId);
      map.jumpTo(
        open && focus
          ? {
              center: [focus.longitude, focus.latitude],
              zoom: Math.max(map.getZoom(), 12),
            }
          : camera(points, open ? undefined : 9),
      );
    });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && collapse();
    if (open) document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reframe on open/close only, not on every selection
  }, [open, collapse]);

  const card = open ? listings.find((l) => l.id === selected) : undefined;
  const landmark = card ? reach[reachIndex] : undefined;
  const size = card ? sizeLabel(card) : undefined;
  const meta = card
    ? [card.certificate_label, card.has_payment_plan ? "Installments" : null]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    // The slot keeps the header's place in the page while the panel is
    // lifted out to full screen, so nothing below it jumps.
    <div ref={slot} className="relative h-[240px] sm:mt-6">
      <div
        ref={panel}
        className={
          open
            ? "fixed inset-0 z-40 bg-[#222]"
            : "absolute inset-0 overflow-hidden bg-[#222] sm:rounded-t-[32px]"
        }
      >
        {/* Mapbox's CSS makes its container position:relative, so it can't
            be the absolutely positioned box itself. */}
        <div
          className={`absolute inset-0 transition-opacity duration-700 ease-out ${ready ? "opacity-100" : "opacity-0"}`}
        >
          <div
            ref={box}
            className="h-full w-full"
            aria-label="Map of this agent's listings"
            role="region"
          />
        </div>
        {failed ? (
          <p className="absolute inset-0 flex items-center justify-center text-sm font-bold text-white/80">
            The map couldn’t load. The listings are below.
          </p>
        ) : null}

        {!open ? (
          <>
            {/* The app's scrim: keeps the buttons and avatar legible on satellite. */}
            <div
              className="pointer-events-none absolute inset-0 z-[1]"
              style={{
                background:
                  "linear-gradient(rgba(0,0,0,.38) 0%, rgba(0,0,0,.04) 22%, transparent 50%, rgba(0,0,0,.22) 100%)",
              }}
            />
            <Link
              href="/"
              className="absolute left-4 top-4 z-[2] flex h-11 items-center gap-2 rounded-full bg-white/95 px-4 font-display text-lg font-extrabold text-primary shadow-[0_2px_8px_rgba(0,0,0,0.18)]"
            >
              <span
                className="h-3 w-3 rounded-full bg-primary"
                aria-hidden="true"
              />{" "}
              Terrain
            </Link>
            {points.length ? (
              <button
                type="button"
                onClick={() => expand()}
                aria-label="View full map of properties"
                className="absolute bottom-[60px] left-0 z-[2] flex min-h-11 items-center p-3 pb-2"
              >
                <span className="flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-2 text-xs font-bold text-primary shadow-[0_2px_8px_rgba(0,0,0,0.18)] transition-transform active:scale-[0.96]">
                  <MapIcon /> View full map
                </span>
              </button>
            ) : null}
          </>
        ) : (
          <div className="absolute inset-x-4 top-4 z-[2] flex items-center gap-3">
            <button
              type="button"
              onClick={collapse}
              aria-label="Close map"
              className="flex h-11 w-11 flex-none items-center justify-center"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full border border-border-rule bg-white text-primary shadow-[0_4px_12px_rgba(0,0,0,0.08)] transition-transform active:scale-[0.94]">
                <BackIcon />
              </span>
            </button>
            <p className="flex h-11 min-w-0 flex-1 items-center rounded-full border border-border-rule bg-white px-4 text-sm font-bold text-primary shadow-[0_4px_12px_rgba(0,0,0,0.08)]">
              <span className="truncate">{title}</span>
            </p>
          </div>
        )}

        {card ? (
          <div
            key={card.id}
            className="agent-card absolute inset-x-4 bottom-5 z-[2] mx-auto max-w-[440px]"
          >
            {landmark ? (
              // MapListingCard: the nearest-landmark tab docked on the card.
              <button
                type="button"
                onClick={() => setReachIndex((i) => (i + 1) % reach.length)}
                aria-label="Nearby landmark. Tap for the next."
                className="flex min-h-11 max-w-[calc(100%-40px)] items-end"
              >
                <span
                  key={reachIndex}
                  className="agent-fade flex min-w-0 items-center gap-[7px] rounded-t-xl bg-[#222] py-2 pl-3.5 pr-2.5 text-[13px] font-bold text-white"
                >
                  <PlaceIcon />
                  <span className="truncate">
                    {reachText(landmark, true)} ·{" "}
                    {landmark.name?.trim() || "Nearby landmark"}
                  </span>
                  <ChevronIcon />
                </span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                setSelected(null);
                setOpen(false);
                onAsk(card.id);
              }}
              className={`flex w-full gap-3 rounded-3xl border border-border-rule bg-white p-2.5 text-left shadow-[0_4px_12px_rgba(0,0,0,0.04)] transition-transform active:scale-[0.98] ${landmark ? "rounded-tl-none" : ""}`}
            >
              <span className="relative h-[104px] w-[104px] flex-none overflow-hidden rounded-xl bg-border-rule">
                {photo(card) ? (
                  <Image
                    src={photo(card)!}
                    alt=""
                    fill
                    sizes="104px"
                    className="object-cover"
                  />
                ) : null}
              </span>
              <span className="min-w-0 flex-1 pt-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate font-display text-2xl font-bold leading-none text-primary">
                    {card.price_label}
                  </span>
                  {card.is_verified ? <VerifiedTag /> : null}
                </span>
                <span className="mt-1.5 block truncate text-sm text-secondary">
                  {card.place_label || "Location unknown"}
                </span>
                <span className="mt-1 block truncate text-[13px] text-secondary">
                  {size ? <b className="text-primary">{size}</b> : null}
                  {size && meta ? " · " : ""}
                  {meta}
                </span>
                <span className="mt-1.5 block font-interactive text-[13px] font-semibold text-primary underline underline-offset-4">
                  Ask about this plot
                </span>
              </span>
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** reachDistanceText: "12 min drive", else straight-line distance. */
function reachText(lm: Landmark, short = false) {
  if ((lm.drive_seconds ?? 0) > 0) {
    const mins = Math.min(999, Math.max(1, Math.round(lm.drive_seconds! / 60)));
    return short ? `${mins} min` : `${mins} min drive`;
  }
  const m = lm.straight_meters ?? 0;
  const d = m < 950 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
  return short ? d : `${d} away`;
}

function VerifiedTag() {
  return (
    <span
      className="flex h-5 w-5 flex-none items-center justify-center rounded-full bg-[#1A5C38]"
      aria-label="Verified"
    >
      <svg
        width="11"
        height="11"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#fff"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m5 12 5 5 9-10" />
      </svg>
    </span>
  );
}

function MapIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#4A7C59"
      strokeWidth="2"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Zm0 0v14m6-12v14" />
    </svg>
  );
}

function BackIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 4 7 12l8 8" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="flex-none"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

function PlaceIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      aria-hidden="true"
      className="flex-none"
    >
      <path d="M12 21s7-6.1 7-11.5A7 7 0 0 0 5 9.5C5 14.9 12 21 12 21Z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  );
}
