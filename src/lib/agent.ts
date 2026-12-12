import { api } from "./api";
import type { Listing } from "./types";

/** One of the agent's live listings, with the server's display labels. */
export type AgentListing = Listing & {
  price_label?: string;
  certificate_label?: string;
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
