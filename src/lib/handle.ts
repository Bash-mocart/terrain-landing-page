import { api } from "./api";

/** A handle's state from the server, every line ready to show. */
export type HandleAnswer = {
  handle: string;
  available: boolean;
  message?: string;
  url?: string;
  /** "bashir.terrain.realestate" */
  url_label?: string;
  /** GET /v1/me/handle only: may this person have a page at all. */
  can_claim?: boolean;
  /** GET /v1/me/handle only: the line under the field. */
  note?: string;
};

export const getMyHandle = () => api.get<HandleAnswer>("/v1/me/handle");
export const checkHandle = (h: string) =>
  api.get<HandleAnswer>(`/v1/handles/${encodeURIComponent(h)}`);
export const claimHandle = (handle: string) =>
  api.put<HandleAnswer>("/v1/me/handle", { handle });
