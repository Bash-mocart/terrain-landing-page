import { api } from "./api";
import type { Listing } from "./types";

/** One of the agent's live listings, with the server's display labels. */
export type AgentListing = Listing & {
  price_label?: string;
  certificate_label?: string;
  /** Terrain's record number for the listing, e.g. "TR-2026-000015". */
  record_number?: string;
};

/** An agent's public page. Every label arrives ready to show and the
 *  listings are capped by the server.
 *
 *  Preview: this reads the staff profile (`GET /v1/staff/{id}`).
 *  `GET /v1/agents/{handle}` (terra-backend feat/agent-pages) replaces it
 *  and adds the handle, bio, link and independent agents. */
export type AgentPage = {
  id: string;
  name: string;
  avatar_url: string;
  role_label: string;
  verified: boolean;
  verified_label: string;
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

export function getAgentPage(id: string) {
  return api.get<AgentPage>(`/v1/staff/${encodeURIComponent(id)}`, {
    next: { revalidate: 60 },
  });
}

/** The agent's link as it reads in a bio. Preview: the handle is the
 *  first name until agents claim one. */
export function agentLink(page: AgentPage) {
  const handle = firstName(page.name).toLowerCase().replace(/[^a-z0-9-]/g, "");
  return { label: `${handle}.terrain.realestate`, url: `https://${handle}.terrain.realestate` };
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
