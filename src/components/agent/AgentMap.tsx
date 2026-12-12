"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import type { AgentListing } from "@/lib/agent";
import { photo, sizeLabel } from "@/lib/agent";
import {
  addExploreLayers,
  CLUSTER_LAYER_ID,
  MARKER_LAYER_ID,
  NIGERIA_CENTER,
  SELECTED_MARKER_LAYER_ID,
  SOURCE_ID,
} from "@/components/explore/exploreMapStyle";

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";
// The light street map (as on the homepage), not explore's satellite: it
// draws fast on 3G instead of sitting black while photo tiles load.
const STYLE = "mapbox://styles/mapbox/streets-v12";

/** The page header: the agent's listings on a map. Tap it to open it full
 *  screen, where the price pills are live and tapping one shows the plot.
 *  Reuses the explore map's clusters and price pills, so 1,000 pins stay
 *  readable. */
export function AgentMap({
  listings,
  onAsk,
}: {
  listings: AgentListing[];
  onAsk: (id: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const fitRef = useRef<(open: boolean, duration?: number) => void>(() => {});
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [failed, setFailed] = useState(!TOKEN);

  useEffect(() => {
    if (!TOKEN || !box.current || mapRef.current) return;
    mapboxgl.accessToken = TOKEN;
    const points = listings.filter((l) => Number.isFinite(l.latitude) && Number.isFinite(l.longitude));
    const map = new mapboxgl.Map({
      container: box.current,
      style: STYLE,
      center: NIGERIA_CENTER,
      zoom: 5,
      interactive: true,
      attributionControl: false,
      pitchWithRotate: false,
      touchPitch: false,
    });
    mapRef.current = map;
    // Collapsed, the avatar overlaps the bottom of the map, so pins keep clear of it.
    const fit = (open: boolean, duration = 0) => {
      if (!points.length) return;
      const bounds = new mapboxgl.LngLatBounds();
      points.forEach((l) => bounds.extend([l.longitude, l.latitude]));
      map.fitBounds(bounds, {
        padding: open ? { top: 90, bottom: 160, left: 50, right: 50 } : { top: 60, bottom: 95, left: 50, right: 50 },
        maxZoom: 13,
        duration,
      });
    };
    map.on("error", (e) => console.warn("agent map:", e.error));
    // "style.load", not "load": "load" waits for every tile, so pins
    // would lag behind the photo on 3G.
    map.on("style.load", () => {
      addExploreLayers(
        map,
        points.map((l) => ({
          id: l.id,
          lng: l.longitude,
          lat: l.latitude,
          price: l.price,
          type: l.type_slug ?? "land",
          verified: !!l.is_verified,
        })),
      );
      fit(false);
    });
    map.on("click", CLUSTER_LAYER_ID, (event) => {
      const f = map.queryRenderedFeatures(event.point, { layers: [CLUSTER_LAYER_ID] })[0];
      const id = f?.properties?.cluster_id;
      const at = (f?.geometry as GeoJSON.Point | undefined)?.coordinates;
      const source = map.getSource(SOURCE_ID) as mapboxgl.GeoJSONSource | undefined;
      if (typeof id !== "number" || !at || !source) return;
      source.getClusterExpansionZoom(id, (err, zoom) => {
        if (!err && zoom != null) map.easeTo({ center: [at[0], at[1]], zoom });
      });
    });
    map.on("click", MARKER_LAYER_ID, (event) => {
      const id = event.features?.[0]?.properties?.id;
      if (typeof id === "string") setPicked(id);
    });
    fitRef.current = fit;
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(box.current);
    map.once("error", () => setFailed(true));
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [listings]);

  // Collapsed it's a picture you scroll past; open, it's a map you use.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const handlers = [map.dragPan, map.scrollZoom, map.touchZoomRotate, map.doubleClickZoom];
    handlers.forEach((h) => (open ? h.enable() : h.disable()));
    document.body.style.overflow = open ? "hidden" : "";
    requestAnimationFrame(() => {
      map.resize();
      fitRef.current(open, 400);
    });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    if (open) document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getLayer(SELECTED_MARKER_LAYER_ID)) return;
    map.setFilter(
      SELECTED_MARKER_LAYER_ID,
      picked ? ["all", ["!", ["has", "point_count"]], ["==", ["get", "id"], picked]] : ["==", ["get", "id"], ""],
    );
  }, [picked]);

  const card = listings.find((l) => l.id === picked);

  return (
    <div className={open ? "fixed inset-0 z-40 bg-[#c9bfae]" : "relative h-[270px] bg-[#c9bfae] sm:mt-6 sm:overflow-hidden sm:rounded-t-[32px]"}>
      {/* Mapbox's CSS makes its container position:relative, so it can't
          be the absolutely positioned box itself. */}
      <div className="absolute inset-0">
        <div ref={box} className="h-full w-full" aria-label="Map of this agent's listings" role="region" />
      </div>
      {failed ? (
        <p className="absolute inset-0 flex items-center justify-center text-sm font-bold text-[#4a4a4a]">Map unavailable</p>
      ) : null}

      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="absolute inset-0 z-[1] cursor-zoom-in"
          aria-label="Open the map full screen"
        />
      ) : null}

      <Link
        href="/"
        className="absolute left-4 top-4 z-[2] flex h-9 items-center gap-2 rounded-full bg-white/95 px-3.5 font-display text-lg font-extrabold text-primary"
      >
        <span className="h-3 w-3 rounded-full bg-primary" aria-hidden="true" /> Terrain
      </Link>

      <button
        type="button"
        onClick={() => {
          setPicked(null);
          setOpen((o) => !o);
        }}
        className={`absolute right-4 z-[2] flex h-10 items-center gap-2 rounded-full bg-white/95 px-4 text-sm font-extrabold text-primary shadow-[0_4px_14px_rgba(9,5,3,0.15)] ${open ? "top-4" : "bottom-20"}`}
      >
        {open ? <CloseIcon /> : <ExpandIcon />} {open ? "Close map" : "Expand map"}
      </button>

      {open && card ? (
        <div className="absolute inset-x-4 bottom-6 z-[2] mx-auto flex max-w-[440px] gap-3 rounded-3xl bg-white p-3 shadow-[0_12px_40px_rgba(9,5,3,0.25)]">
          <div className="relative h-24 w-24 flex-none overflow-hidden rounded-2xl bg-[#e9e4dc]">
            {photo(card) ? <Image src={photo(card)!} alt="" fill sizes="96px" className="object-cover" /> : null}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-display text-[26px] font-extrabold leading-none text-primary">{card.price_label}</p>
            <p className="mt-1 truncate text-sm font-bold text-primary">{card.place_label}</p>
            <p className="truncate text-[13px] text-secondary">
              {[sizeLabel(card), card.certificate_label].filter(Boolean).join(" · ")}
            </p>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onAsk(card.id);
              }}
              className="mt-1 min-h-9 text-sm font-extrabold text-primary underline underline-offset-4"
            >
              Ask about this plot
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ExpandIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}
