import { api } from "@/lib/api";

// An independent agent adding a listing on the web. The backend's own
// routes (terra-backend internal/agentlisting) plus the shared rules,
// taxonomy, uploads and video-import config the app's wizard reads, so the
// web checks exactly what the server will.

export type Eligibility = {
  can_list: boolean;
  reason?: "verify_identity" | "company_team";
  message?: string;
};

export type ListingRules = {
  title_documents: { key: string; label: string; about?: string }[];
  min_price_naira: number;
  min_photos: number;
  max_photos: number;
  about_min_chars: number;
  plot_sqm: number;
  payment_plans: {
    durations: number[];
    deposit_percents: number[];
    max_plans: number;
    max_months: number;
  };
};

export type Taxonomy = {
  types: {
    slug: string;
    name: string;
    subtypes: { slug: string; name: string }[];
  }[];
};

export type VideoImportConfig = {
  enabled?: boolean;
  label?: string;
  hint?: string;
  field?: string;
  action?: string;
  importing?: string;
};

export type ImportedVideo = {
  video_url: string;
  cover_url?: string;
  description?: string;
  source_url: string;
  handle?: string;
};

export type Place = { address: string; city: string; state: string };

/** What the server read in an imported post, for the form to fill in. Any
 *  field the post doesn't state is missing. Warnings are display-ready. */
export type PostDetails = {
  kind?: string;
  price?: number;
  size?: number;
  unit?: "plots" | "sqm";
  title_document?: string;
  area?: string;
  warnings?: string[];
};

export const getEligibility = () =>
  api.get<Eligibility>("/v1/agent/eligibility");
export const getRules = () => api.get<ListingRules>("/v1/listings/rules");
export const getTaxonomy = () => api.get<Taxonomy>("/v1/listings/taxonomy");
export const getVideoImport = () =>
  api
    .get<{ value?: VideoImportConfig }>("/v1/config/video_import")
    .then((r) => r.value ?? {});
export const importVideo = (url: string) =>
  api.post<ImportedVideo>("/v1/agent/uploads/import", { url: url.trim() });
export const readImport = (videoUrl: string) =>
  api.post<PostDetails>("/v1/agent/uploads/read", { video_url: videoUrl });
export const createAgentListing = (body: Record<string, unknown>) =>
  api.post<{ id: string }>("/v1/agent/listings", body);

/** Presign, then PUT the bytes straight to Terrain's media store. Resolves
 *  to the public URL the listing sends. */
export async function uploadFile(
  file: File,
  purpose: "listing_media" | "title_document" | "avatar" | "intro_video",
  onProgress?: (fraction: number) => void,
): Promise<string> {
  const presign = await api.post<{
    upload_url: string;
    headers: Record<string, string>;
    public_url: string;
  }>("/v1/uploads/presign", {
    filename: file.name,
    content_type: file.type,
    size: file.size,
    purpose,
  });
  // XHR, not fetch: fetch can't report upload progress, and on 3G a
  // 40 MB video needs a bar.
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", presign.upload_url);
    // Content-Length is set by the browser from the body; it can't be set by hand.
    Object.entries(presign.headers).forEach(
      ([k, v]) =>
        k.toLowerCase() !== "content-length" && xhr.setRequestHeader(k, v),
    );
    xhr.upload.onprogress = (e) =>
      e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () =>
      xhr.status < 300
        ? resolve()
        : reject(new Error("The upload didn't finish. Try again."));
    xhr.onerror = () =>
      reject(
        new Error(
          "The upload didn't finish. Check your connection and try again.",
        ),
      );
    xhr.send(file);
  });
  return presign.public_url;
}

/** The app's GeocodingService.reverse: the most specific place under the
 *  pin, with its city and state from Mapbox's context. */
export async function reversePlace(
  lng: number,
  lat: number,
): Promise<Place | null> {
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";
  if (!token) return null;
  const url = new URL(
    `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json`,
  );
  url.searchParams.set("access_token", token);
  url.searchParams.set("country", "NG");
  url.searchParams.set("types", "place,locality,district,region,country");
  url.searchParams.set("limit", "1");
  const res = await fetch(url);
  if (!res.ok) return null;
  type Feature = {
    text?: string;
    place_name?: string;
    place_type?: string[];
    context?: { id?: string; text?: string }[];
  };
  const f = ((await res.json()) as { features?: Feature[] }).features?.[0];
  if (!f) return null;
  let city = "",
    state = "";
  const types = f.place_type ?? [];
  if (
    ["place", "locality", "district", "neighborhood"].some((t) =>
      types.includes(t),
    )
  )
    city = f.text ?? "";
  else if (types.includes("region")) state = f.text ?? "";
  for (const c of f.context ?? []) {
    const id = c.id ?? "";
    if (!city && /^(place|locality|district)\./.test(id)) city = c.text ?? "";
    if (!state && id.startsWith("region.")) state = c.text ?? "";
  }
  const address = (f.place_name ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(
      (p, i, all) =>
        p && (i === 0 || p.toLowerCase() !== all[i - 1].toLowerCase()),
    )
    .join(", ");
  return { address, city, state };
}

/** Where sign-in should return to (read once by the OTP form). */
export const AFTER_LOGIN_KEY = "terra_after_login";
