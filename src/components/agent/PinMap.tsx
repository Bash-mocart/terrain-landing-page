"use client";

import { useEffect, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { searchPlaces, type PlaceSearchResult } from "@/lib/geocoding";

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";
// The app's "Where" step is on satellite, so the agent can see the plot itself.
const STYLE = "mapbox://styles/mapbox/satellite-streets-v12";

/** Move the map until the pin sits on the property. The pin stays in the
 *  middle; the map reports its centre when it stops. Search flies to a
 *  town or district first. */
export function PinMap({
  initial,
  initialQuery = "",
  onPin,
}: {
  initial: { lng: number; lat: number } | null;
  /** A town or district to search for first (read from an imported post). */
  initialQuery?: string;
  onPin: (p: { lng: number; lat: number }) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const onPinRef = useRef(onPin);
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    onPinRef.current = onPin;
  });

  useEffect(() => {
    if (!TOKEN || !box.current) return;
    mapboxgl.accessToken = TOKEN;
    const map = new mapboxgl.Map({
      container: box.current,
      style: STYLE,
      center: initial ? [initial.lng, initial.lat] : [8.68, 9.08],
      zoom: initial ? 16 : 5.5,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(
      new mapboxgl.AttributionControl({ compact: true }),
      "bottom-right",
    );
    map.on("movestart", () => setMoving(true));
    map.on("moveend", () => {
      setMoving(false);
      // Only a pin someone placed counts: not the whole-country start.
      if (map.getZoom() >= 13) onPinRef.current(map.getCenter());
    });
    mapRef.current = map;
    return () => map.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the map is made once
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(
      () =>
        searchPlaces(query, ctrl.signal)
          .then(setResults)
          .catch(() => {}),
      250,
    );
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  return (
    <div className="relative h-[52dvh] min-h-[320px] overflow-hidden rounded-3xl bg-[#222]">
      <div className="absolute inset-0">
        <div ref={box} className="h-full w-full" />
      </div>
      {/* The pin: its tip is the map's centre. */}
      <div className="pointer-events-none absolute left-1/2 top-1/2 z-[1] -translate-x-1/2 -translate-y-full">
        <svg
          width="36"
          height="46"
          viewBox="0 0 36 46"
          aria-hidden="true"
          className={`drop-shadow-[0_6px_8px_rgba(0,0,0,0.35)] transition-transform duration-200 ${moving ? "-translate-y-2" : ""}`}
        >
          <path
            d="M18 45S2 28.6 2 17.5a16 16 0 0 1 32 0C34 28.6 18 45 18 45Z"
            fill="#222"
            stroke="#fff"
            strokeWidth="2.5"
          />
          <circle cx="18" cy="17.5" r="6" fill="#fff" />
        </svg>
      </div>
      <div className="absolute inset-x-3 top-3 z-[2]">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search a town or district"
          aria-label="Search a town or district"
          className="h-12 w-full rounded-full border border-border-rule bg-white px-5 text-[15px] text-primary shadow-[0_4px_12px_rgba(0,0,0,0.12)] outline-none focus:border-[#4A7C59]"
        />
        {results.length && query ? (
          <ul className="mt-2 overflow-hidden rounded-2xl border border-border-rule bg-white shadow-[0_8px_24px_rgba(0,0,0,0.16)]">
            {results.map((r) => (
              <li key={`${r.lng},${r.lat}`}>
                <button
                  type="button"
                  onClick={() => {
                    mapRef.current?.flyTo({
                      center: [r.lng, r.lat],
                      zoom: 15,
                      duration: 900,
                    });
                    setQuery("");
                    setResults([]);
                  }}
                  className="flex min-h-12 w-full flex-col justify-center px-5 py-2 text-left hover:bg-[#f6f4f1]"
                >
                  <span className="text-[15px] font-bold text-primary">
                    {r.name}
                  </span>
                  <span className="text-[13px] text-secondary">{r.region}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
