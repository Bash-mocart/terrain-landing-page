import { api } from "./api";
import type { Listing } from "./types";

/** One of the agent's live listings, with the server's display labels. */
export type AgentListing = Listing & {
  price_label?: string;
  certificate_label?: string;
  /** Terrain's record number for the listing, e.g. "TR-2026-000015". */
  record_number?: string;
};

/** An agent's public page (`GET /v1/agents/{handle}`, what
 *  {handle}.terrain.realestate shows). Every label arrives ready to show
 *  and the listings are capped by the server. */
export type AgentPage = {
  id: string;
  /** Set when read by handle. */
  handle?: string;
  name: string;
  avatar_url: string;
  role_label: string;
  verified: boolean;
  verified_label: string;
  /** Missing for an independent agent. */
  company?: { id: string; name: string; logo_url: string; verified: boolean };
  reply_label?: string;
  stats: { value: string; label: string }[];
  listings: AgentListing[];
  /** Every live listing with its coordinates, for the map and filters. */
  map_listings: AgentListing[];
  see_all_label?: string;
  /** The agent's own words and their 15-second intro. Not on the staff
   *  endpoint yet; the preview fills them in (see the page). */
  bio?: string;
  intro_video_url?: string;
  /** Opens WhatsApp with the agent. TODO(backend): a Terrain redirect
   *  (/v1/agents/{handle}/whatsapp?text=…) that counts the tap and sends
   *  the buyer to wa.me on the phone verified at sign-up, so the number
   *  is never printed on the page and is never one the agent typed in. */
  whatsapp_url?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** By handle; a staff member's id still opens their profile (old links). */
export function getAgentPage(handleOrId: string) {
  const path = UUID.test(handleOrId) ? "/v1/staff/" : "/v1/agents/";
  return api.get<AgentPage>(path + encodeURIComponent(handleOrId), {
    next: { revalidate: 60 },
  });
}

/** The agent's link as it reads in a bio. Before they claim a handle,
 *  their profile on terrain.ng. */
export function agentLink(page: AgentPage) {
  if (!page.handle) return { label: `terrain.ng/agent/${page.id}`, url: `https://terrain.ng/agent/${page.id}` };
  return { label: `${page.handle}.terrain.realestate`, url: `https://${page.handle}.terrain.realestate` };
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || name;
}

/** "990 sqm". TODO(backend): the agent endpoint should send `size_label`
 *  like it sends `price_label` (CLAUDE.md, minimize client processing). */
export function sizeLabel(l: AgentListing) {
  return l.size_sqm ? `${l.size_sqm.toLocaleString("en-NG")} sqm` : "";
}

/** The first still: a listing's media can lead with its video. */
export function photo(l: AgentListing) {
  return l.image_urls?.find((u) => /^https:\/\//.test(u) && !VIDEO.test(u));
}

const VIDEO = /\.(mp4|mov|webm|m4v)(\?|$)/i;

/** The first video among the listings' media. */
export function firstVideo(listings: AgentListing[]) {
  for (const l of listings) {
    const v = l.image_urls?.find((u) => VIDEO.test(u));
    if (v) return v;
  }
  return undefined;
}

/** The first WhatsApp message, filled in so the buyer keeps a record of
 *  what was offered: the plot, its Terrain record number and the page. */
export function whatsappText(first: string, pageUrl: string, l?: AgentListing) {
  if (!l) return `Hi ${first}, I found your page on Terrain and I'd like to ask about your listings.\n${pageUrl}`;
  const ref = l.record_number ? ` (${l.record_number})` : "";
  return `Hi ${first}, I saw your ${l.price_label} plot in ${l.place_label} on Terrain${ref}. Is it still available?\n${pageUrl}`;
}
