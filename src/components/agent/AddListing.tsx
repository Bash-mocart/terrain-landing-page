"use client";

import Image from "next/image";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import {
  AFTER_LOGIN_KEY,
  createAgentListing,
  getEligibility,
  getRules,
  getTaxonomy,
  getVideoImport,
  importVideo,
  readImport,
  reversePlace,
  uploadFile,
  type Eligibility,
  type ListingRules,
  type Place,
  type Taxonomy,
  type VideoImportConfig,
} from "@/lib/agentListing";
import { getMyHandle, type HandleAnswer } from "@/lib/handle";
import { HandlePicker } from "./HandlePicker";
import { IntroPicker, ProfileStep } from "./Setup";

const PinMap = dynamic(() => import("./PinMap").then((m) => m.PinMap), {
  ssr: false,
  loading: () => (
    <div className="h-[44dvh] min-h-[280px] animate-pulse rounded-3xl bg-[#e8e4dc]" />
  ),
});

// Setting up comes first, for an agent without a handle: they pick their
// page's address ({handle}.terrain.realestate) and see the link buyers
// will get, add their photo and a few words, then optionally an intro video.
// Then an independent agent adds a property in three screens: the property
// (land or a home, then its video and photos, or an Instagram/TikTok
// link), its price and place, then its papers. Everything else the app's
// wizard asks is optional and left out. It sends to the agent's own route,
// POST /v1/agent/listings, which titles it and holds it for Terrain's review.

type Media = {
  id: string;
  name: string;
  url?: string;
  preview?: string;
  video: boolean;
  progress: number;
  error?: string;
};
type Draft = {
  clientDraftId: string;
  kind: string;
  media: Media[];
  pin: { lng: number; lat: number } | null;
  place: Place | null;
  size: string;
  unit: "plots" | "sqm";
  price: string;
  certificate: string;
  description: string;
  // From reading an imported post: a town or district for the map search,
  // warnings about the video, and whether any field was filled in.
  area: string;
  warnings: string[];
  filled: boolean;
};

const STORE = "terra_agent_listing_draft";
const STEPS = ["The property", "Price and place", "About it"] as const;
// Mirrors the upload caps in terra-backend internal/upload/presign.go.
// TODO(backend): serve these in /v1/listings/rules.
const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

const fresh = (): Draft => ({
  clientDraftId: crypto.randomUUID(),
  kind: "",
  media: [],
  pin: null,
  place: null,
  size: "",
  unit: "plots",
  price: "",
  certificate: "",
  description: "",
  area: "",
  warnings: [],
  filled: false,
});

const digits = (s: string) => s.replace(/\D/g, "");
const naira = (s: string) => (s ? `₦${Number(s).toLocaleString("en-NG")}` : "");

export function AddListing() {
  const [gate, setGate] = useState<
    "loading" | "signin" | "ready" | Eligibility
  >("loading");
  const [rules, setRules] = useState<ListingRules | null>(null);
  const [taxonomy, setTaxonomy] = useState<Taxonomy | null>(null);
  const [importCfg, setImportCfg] = useState<VideoImportConfig>({});
  const [draft, setDraft] = useState<Draft | null>(null);
  const [step, setStep] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  // Their page's address; undefined while loading, null if it didn't load
  // (the listing flow doesn't wait on it).
  const [mine, setMine] = useState<HandleAnswer | null | undefined>(undefined);
  const [setup, setSetup] = useState<"link" | "profile" | "intro" | null>(null);

  useEffect(() => {
    getEligibility()
      .then((e) => setGate(e.can_list ? "ready" : e))
      .catch((e) =>
        setGate(
          e instanceof ApiError && e.status === 401
            ? "signin"
            : {
                can_list: false,
                message: "We couldn't load this page. Refresh to try again.",
              },
        ),
      );
    getMyHandle()
      .then((m) => {
        setMine(m);
        if (m.can_claim && !m.handle) setSetup("link");
      })
      .catch(() => setMine(null));
    getRules()
      .then(setRules)
      .catch(() => {});
    getTaxonomy()
      .then(setTaxonomy)
      .catch(() => {});
    getVideoImport()
      .then(setImportCfg)
      .catch(() => {});
    // A draft survives a refresh or a dropped connection: finished uploads only.
    try {
      const saved = JSON.parse(
        localStorage.getItem(STORE) ?? "null",
      ) as Draft | null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring from storage once, after mount
      setDraft(
        saved && "unit" in saved
          ? {
              ...fresh(),
              ...saved,
              media: saved.media.filter((m) => m.url),
            }
          : fresh(),
      );
    } catch {
      setDraft(fresh());
    }
  }, []);

  useEffect(() => {
    if (!draft || done) return;
    const keep = {
      ...draft,
      media: draft.media
        .filter((m) => m.url)
        .map((m) => ({
          ...m,
          preview: m.video ? m.preview?.replace(/^blob:.*/, "") : m.url,
        })),
    };
    localStorage.setItem(STORE, JSON.stringify(keep));
  }, [draft, done]);

  const set = (patch: Partial<Draft>) =>
    setDraft((d) => (d ? { ...d, ...patch } : d));

  if (gate === "loading" || !draft || !rules || !taxonomy || (gate === "ready" && mine === undefined))
    return (
      <Shell>
        <p className="py-24 text-center text-secondary">Loading…</p>
      </Shell>
    );
  if (gate === "signin") {
    return (
      <Shell>
        <Notice
          title="Sign in to add a listing"
          body="Use the phone number you verified on Terrain."
        >
          <button
            type="button"
            onClick={() => {
              sessionStorage.setItem(AFTER_LOGIN_KEY, "/agent/new");
              window.location.href = "/login";
            }}
            className={`mt-6 ${PRIMARY}`}
          >
            Sign in
          </button>
        </Notice>
      </Shell>
    );
  }
  if (gate !== "ready") {
    return (
      <Shell>
        <Notice
          title={
            gate.reason === "company_team"
              ? "List from your company"
              : gate.reason === "verify_identity"
                ? "Verify your identity first"
                : "Something went wrong"
          }
          body={gate.message ?? ""}
        />
      </Shell>
    );
  }
  if (setup && mine) {
    const n = { link: 1, profile: 2, intro: 3 }[setup];
    return (
      <Shell>
        <div className="py-10">
          <p className="mb-4 text-[13px] font-bold uppercase tracking-[0.12em] text-secondary">Setting up your page · {n} of 3</p>
          {setup === "link" ? (
            <>
              <Question
                art="setup_link"
                title="Pick your link"
                hint="Your listings go on your own page. Put its link in your Instagram or TikTok bio, and buyers open it from there."
              />
              <HandlePicker
                mine={mine}
                saveLabel="Use this link"
                onSaved={(a) => {
                  setMine({ ...mine, ...a });
                  setSetup("profile");
                }}
              />
            </>
          ) : setup === "profile" ? (
            <>
              <Question title="Your photo and a few words" hint="They sit at the top of your page, under your name." />
              <ProfileStep minChars={rules.about_min_chars} onDone={() => setSetup("intro")} />
            </>
          ) : (
            <>
              <Question art="setup_intro" title="Add an intro video" hint="Optional. It plays when buyers tap your photo." />
              <IntroPicker
                current={mine.intro_video_url ?? ""}
                skipLabel="Skip for now"
                onDone={(url) => {
                  setMine({ ...mine, intro_video_url: url });
                  setSetup(null);
                }}
              />
            </>
          )}
        </div>
      </Shell>
    );
  }
  if (done) {
    return (
      <Shell>
        <Notice
          title="Sent for review"
          art="setup_sent"
          body={`Terrain checks every listing before buyers see it. It shows on ${mine?.url_label ?? "your page"} once it’s approved.`}
        >
          <button
            type="button"
            onClick={() => {
              setDraft(fresh());
              setStep(0);
              setDone(false);
            }}
            className={`mt-6 ${PRIMARY}`}
          >
            Add another
          </button>
        </Notice>
      </Shell>
    );
  }

  const stills = draft.media.filter((m) => m.url && !m.video).length;
  const mediaBusy = draft.media.some((m) => !m.url && !m.error);
  const price = Number(draft.price || 0);
  const sizeSqm =
    Number(draft.size || 0) * (draft.unit === "plots" ? rules.plot_sqm : 1);

  // What still stands between the agent and the next screen; "" = nothing.
  const blocker = [
    !draft.kind
      ? "Pick land or a home."
      : mediaBusy
        ? "Wait for the uploads to finish."
        : stills < rules.min_photos
          ? `Add at least ${rules.min_photos} photos.`
          : "",
    price < rules.min_price_naira
      ? `Enter the price (at least ${naira(String(rules.min_price_naira))}).`
      : !(sizeSqm > 0)
        ? "Enter the size."
        : !draft.pin
          ? "Move the map until the pin is on the property."
          : "",
    !draft.certificate
      ? "Pick the title document."
      : draft.description.trim().length < rules.about_min_chars
        ? `Say a little about it (at least ${rules.about_min_chars} characters).`
        : "",
  ][step];

  const submit = async () => {
    setSending(true);
    setError("");
    try {
      await createAgentListing({
        client_draft_id: draft.clientDraftId,
        type_slug: draft.kind,
        listing_kind: draft.kind === "land" ? "land" : "property",
        description: draft.description.trim(),
        price,
        size_sqm: sizeSqm,
        longitude: draft.pin!.lng,
        latitude: draft.pin!.lat,
        address: draft.place?.address || "Pin location",
        city: draft.place?.city ?? "",
        state: draft.place?.state ?? "",
        certificate_type: draft.certificate,
        image_urls: draft.media.flatMap((m) => (m.url ? [m.url] : [])),
        boundary_approximate: true,
      });
      localStorage.removeItem(STORE);
      setDone(true);
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.message
          : "We couldn’t send it. Check your connection and try again.",
      );
    } finally {
      setSending(false);
    }
  };

  const last = step === STEPS.length - 1;

  return (
    <Shell>
      <header className="sticky top-0 z-10 -mx-5 bg-canvas/95 px-5 pb-3 pt-4 backdrop-blur">
        <div className="flex items-center gap-3">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => setStep(step - 1)}
              aria-label="Back"
              className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-primary"
            >
              <BackIcon />
            </button>
          ) : (
            <Link
              href="/"
              className="font-display text-lg font-extrabold text-primary"
            >
              Terrain
            </Link>
          )}
          <p className="ml-auto text-[13px] font-bold text-secondary">
            {step + 1} of {STEPS.length}
          </p>
        </div>
        <div className="mt-3 flex gap-1" aria-hidden="true">
          {STEPS.map((s, i) => (
            <span
              key={s}
              className={`h-1 flex-1 rounded-full transition-colors duration-300 ${i <= step ? "bg-[#222]" : "bg-border-rule"}`}
            />
          ))}
        </div>
      </header>

      <section
        key={step}
        className="agent-rise pb-40 pt-4"
        style={{ "--i": 0 } as React.CSSProperties}
      >
        {step === 0 ? (
          <>
            <Question title="Add your property" />
            <div className="grid grid-cols-2 gap-3">
              {taxonomy.types.map((t) => (
                <Choice
                  key={t.slug}
                  active={draft.kind === t.slug}
                  onClick={() => set({ kind: t.slug })}
                  big
                >
                  {t.slug === "land" ? "Land" : "A home"}
                </Choice>
              ))}
            </div>
            <MediaPicker
              draft={draft}
              setDraft={setDraft}
              rules={rules}
              importCfg={importCfg}
            />
          </>
        ) : null}

        {step === 1 ? (
          <>
            <Question
              title="Price and place"
              hint={
                draft.filled
                  ? "Filled in from your post. Check each one."
                  : undefined
              }
            />
            <input
              inputMode="numeric"
              value={naira(draft.price)}
              onChange={(e) => set({ price: digits(e.target.value) })}
              placeholder="Price (₦)"
              className={`${INPUT} w-full`}
              aria-label="Price"
            />
            <div className="mt-3 flex gap-2">
              <input
                inputMode="decimal"
                value={draft.size}
                onChange={(e) =>
                  set({ size: e.target.value.replace(/[^\d.]/g, "") })
                }
                placeholder="Size"
                className={`${INPUT} min-w-0 flex-1`}
                aria-label="Size"
              />
              <div
                className="flex flex-none rounded-2xl border border-border-rule bg-white p-1"
                role="group"
                aria-label="Unit"
              >
                {(["plots", "sqm"] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={draft.unit === u}
                    onClick={() => set({ unit: u })}
                    className={`min-w-16 rounded-xl px-3 font-interactive text-[15px] font-semibold ${draft.unit === u ? "bg-[#222] text-white" : "text-primary"}`}
                  >
                    {u === "plots" ? "Plots" : "sqm"}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-5">
              <PinMap
                initial={draft.pin}
                initialQuery={draft.pin ? "" : draft.area}
                onPin={(p) => {
                  set({ pin: { lng: p.lng, lat: p.lat } });
                  reversePlace(p.lng, p.lat)
                    .then((place) => place && set({ place }))
                    .catch(() => {});
                }}
              />
            </div>
            <p className="mt-3 min-h-6 text-[15px] text-primary">
              {draft.place?.address ??
                "Move the map until the pin sits on the property."}
            </p>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <Question title="About it" />
            <p className="mb-2 text-[15px] font-bold text-primary">
              Which title does it have?
            </p>
            <div className="flex flex-wrap gap-2">
              {rules.title_documents.map((d) => (
                <Choice
                  key={d.key}
                  active={draft.certificate === d.key}
                  onClick={() => set({ certificate: d.key })}
                >
                  {d.label}
                </Choice>
              ))}
            </div>
            <p className="mb-2 mt-7 text-[15px] font-bold text-primary">
              Tell buyers about it
            </p>
            <textarea
              value={draft.description}
              onChange={(e) => set({ description: e.target.value })}
              rows={5}
              placeholder="The road in, the neighbours, what’s nearby."
              className={`${INPUT} h-auto w-full py-3 leading-relaxed`}
              aria-label="About it"
            />
            <p className="mt-1.5 text-[13px] text-secondary">
              No phone numbers or links: buyers reach you through your page.
            </p>
          </>
        ) : null}
      </section>

      <footer className="fixed inset-x-0 bottom-0 z-10 border-t border-border-rule bg-canvas/95 px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto max-w-[520px]">
          {error ? (
            <p
              className="mb-2 text-center text-sm font-bold text-[#B42318]"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          {blocker ? (
            <p className="mb-2 text-center text-[13px] text-secondary">
              {blocker}
            </p>
          ) : null}
          <button
            type="button"
            disabled={!!blocker || sending}
            onClick={() => (last ? submit() : setStep(step + 1))}
            className={`${PRIMARY} transition-[opacity,transform] active:scale-[0.98] disabled:opacity-40`}
          >
            {last ? (sending ? "Sending…" : "Send for review") : "Continue"}
          </button>
        </div>
      </footer>
    </Shell>
  );
}

/** Photos and videos: paste an Instagram or TikTok link, or pick files. */
function MediaPicker({
  draft,
  setDraft,
  rules,
  importCfg,
}: {
  draft: Draft;
  setDraft: React.Dispatch<React.SetStateAction<Draft | null>>;
  rules: ListingRules;
  importCfg: VideoImportConfig;
}) {
  const [link, setLink] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [reading, setReading] = useState(false);
  const full = draft.media.length >= rules.max_photos;

  const bringIn = async () => {
    setImporting(true);
    setImportError("");
    try {
      const v = await importVideo(link);
      setDraft((d) =>
        d
          ? {
              ...d,
              media: [
                ...d.media,
                {
                  id: crypto.randomUUID(),
                  name: v.handle ? `@${v.handle}` : "Imported video",
                  url: v.video_url,
                  preview: v.cover_url,
                  video: true,
                  progress: 1,
                },
              ],
              // The caption fills an empty description, as in the app.
              description: d.description.trim()
                ? d.description
                : (v.description ?? ""),
            }
          : d,
      );
      setLink("");
      setImporting(false);
      // Then read the post for the price, size and title: it fills only
      // what the agent hasn't typed, and they check it on the next screens.
      setReading(true);
      try {
        const p = await readImport(v.video_url);
        setDraft((d) => {
          if (!d) return d;
          const next = {
            ...d,
            warnings: [...d.warnings, ...(p.warnings ?? [])],
          };
          if (!d.kind && p.kind) next.kind = p.kind;
          if (!d.price && p.price) next.price = String(p.price);
          if (!d.size && p.size && p.unit)
            Object.assign(next, { size: String(p.size), unit: p.unit });
          if (!d.certificate && p.title_document)
            next.certificate = p.title_document;
          if (!d.area && p.area) next.area = p.area;
          next.filled =
            d.filled || !!(p.kind || p.price || p.size || p.title_document);
          return next;
        });
      } catch {
        // Reading is a help, not a step: the agent fills the form in.
      } finally {
        setReading(false);
      }
    } catch (e) {
      setImportError(
        e instanceof ApiError
          ? e.message
          : "We couldn’t bring in that video. Try again.",
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="mt-6">
      {importCfg.enabled && !full ? (
        <div className="flex gap-2">
          <input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            inputMode="url"
            placeholder="Paste an Instagram or TikTok link"
            aria-label="Instagram or TikTok link"
            className={`${INPUT} min-w-0 flex-1 text-[15px]`}
          />
          <button
            type="button"
            disabled={!link.trim() || importing}
            onClick={bringIn}
            className="h-14 flex-none rounded-2xl bg-[#222] px-5 font-interactive text-[15px] font-semibold text-white disabled:opacity-40"
          >
            {importing ? "Bringing in…" : "Add"}
          </button>
        </div>
      ) : null}
      {importError ? (
        <p className="mt-2 text-[13px] font-bold text-[#B42318]" role="alert">
          {importError}
        </p>
      ) : null}
      {reading ? (
        <p
          className="mt-2 animate-pulse text-[13px] text-secondary"
          role="status"
        >
          Reading the post for the price, size and title…
        </p>
      ) : null}
      {draft.warnings.map((w) => (
        <p
          key={w}
          className="mt-3 rounded-2xl border border-border-rule bg-white px-4 py-3 text-[14px] font-semibold leading-snug text-primary"
          role="alert"
        >
          {w}
        </p>
      ))}
      <Uploader
        label="Photos or videos"
        accept="image/jpeg,image/png,video/mp4,video/quicktime"
        purpose="listing_media"
        items={draft.media}
        onChange={(media) =>
          setDraft((d) => (d ? { ...d, media: media(d.media) } : d))
        }
        max={rules.max_photos}
        grid
      />
      <p className="mt-3 text-[13px] text-secondary">
        At least {rules.min_photos} photos. The first is the cover.
      </p>
    </div>
  );
}

const PRIMARY =
  "flex h-14 w-full items-center justify-center rounded-full bg-[#222] font-interactive text-base font-semibold text-white";

function Uploader({
  label,
  accept,
  purpose,
  items,
  onChange,
  max,
  grid = false,
}: {
  label: string;
  accept: string;
  purpose: "listing_media";
  items: Media[];
  onChange: (update: (items: Media[]) => Media[]) => void;
  max: number;
  grid?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const patch = (id: string, p: Partial<Media>) =>
    onChange((all) => all.map((m) => (m.id === id ? { ...m, ...p } : m)));

  const add = (files: FileList | null) => {
    const room = max - items.length;
    Array.from(files ?? [])
      .slice(0, Math.max(0, room))
      .forEach((file) => {
        const video = file.type.startsWith("video/");
        const id = crypto.randomUUID();
        const tooBig = file.size > (video ? MAX_VIDEO_BYTES : MAX_FILE_BYTES);
        onChange((all) => [
          ...all,
          {
            id,
            name: file.name,
            video,
            progress: 0,
            preview:
              file.type.startsWith("image/") || video
                ? URL.createObjectURL(file)
                : undefined,
            error: tooBig
              ? video
                ? "Videos can be up to 200 MB."
                : "Files can be up to 20 MB."
              : undefined,
          },
        ]);
        if (tooBig) return;
        uploadFile(file, purpose, (f) => patch(id, { progress: f }))
          .then((url) => patch(id, { url, progress: 1 }))
          .catch((e: Error) =>
            patch(id, {
              error:
                e instanceof ApiError
                  ? "That file type isn’t supported."
                  : e.message,
            }),
          );
      });
  };

  return (
    <div className="mt-5">
      <div className={grid ? "grid grid-cols-3 gap-2" : "flex flex-col gap-2"}>
        {items.map((m, i) => (
          <div
            key={m.id}
            className={`relative overflow-hidden rounded-2xl border border-border-rule bg-[#f3f0ec] ${grid ? "aspect-square" : "flex min-h-14 items-center gap-3 px-3 py-2"}`}
          >
            {grid && m.preview ? (
              m.video && m.preview.startsWith("blob:") ? (
                <video
                  src={m.preview}
                  muted
                  playsInline
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- local blob previews and uploaded files
                <img
                  src={m.preview}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover"
                />
              )
            ) : null}
            {!grid ? (
              <span className="min-w-0 flex-1 truncate text-[15px] text-primary">
                {m.name}
              </span>
            ) : null}
            {grid && i === 0 ? (
              <span className="absolute left-1.5 top-1.5 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-bold text-primary">
                Cover
              </span>
            ) : null}
            {grid && m.video ? (
              <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-bold text-white">
                Video
              </span>
            ) : null}
            {!m.url && !m.error ? (
              <span className="absolute inset-x-2 bottom-2 h-1.5 overflow-hidden rounded-full bg-white/70">
                <span
                  className="block h-full bg-[#222] transition-[width]"
                  style={{ width: `${Math.round(m.progress * 100)}%` }}
                />
              </span>
            ) : null}
            {m.error ? (
              <span
                className={`${grid ? "absolute inset-0 flex items-center justify-center bg-white/85 p-2 text-center" : ""} text-[12px] font-bold text-[#B42318]`}
              >
                {m.error}
              </span>
            ) : null}
            <button
              type="button"
              onClick={() =>
                onChange((all) => all.filter((x) => x.id !== m.id))
              }
              aria-label={`Remove ${m.name}`}
              className={`${grid ? "absolute right-0 top-0" : ""} flex h-11 w-11 flex-none items-center justify-center`}
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-primary shadow">
                <CloseIcon />
              </span>
            </button>
          </div>
        ))}
        {items.length < max ? (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className={`flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#222]/25 font-interactive text-[13px] font-semibold text-primary ${grid ? "aspect-square flex-col p-2 text-center" : "h-14"}`}
          >
            <PlusIcon /> {label}
          </button>
        ) : null}
      </div>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple
        hidden
        onChange={(e) => (add(e.target.files), (e.target.value = ""))}
      />
    </div>
  );
}

const INPUT =
  "h-14 rounded-2xl border border-border-rule bg-white px-4 text-[17px] text-primary outline-none transition-colors focus:border-[#4A7C59]";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto min-h-dvh max-w-[520px] bg-canvas px-5">
      {children}
    </main>
  );
}

/** A painted scene above a heading; decorative, so screen readers skip it. */
function Art({ name }: { name: string }) {
  return (
    <Image src={`/illustrations/${name}.webp`} alt="" width={0} height={0} sizes="240px" priority className="mb-4 h-[160px] w-auto" />
  );
}

function Question({ title, hint, art }: { title: string; hint?: string; art?: string }) {
  return (
    <div className="mb-6">
      {art ? <Art name={art} /> : null}
      <h1 className="font-display text-[36px] font-extrabold leading-[0.95] tracking-[-0.02em] text-primary">
        {title}
      </h1>
      {hint ? (
        <p className="mt-2 text-[15px] leading-snug text-secondary">{hint}</p>
      ) : null}
    </div>
  );
}

function Choice({
  active,
  onClick,
  children,
  big = false,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  big?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`border font-interactive font-semibold transition-[background-color,color,transform] active:scale-[0.97] ${
        active
          ? "border-[#222] bg-[#222] text-white"
          : "border-border-rule bg-white text-primary"
      } ${big ? "h-24 rounded-3xl text-xl" : "min-h-11 rounded-full px-4 text-[15px]"}`}
    >
      {children}
    </button>
  );
}

function Notice({
  title,
  body,
  art,
  children,
}: {
  title: string;
  body: string;
  art?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col justify-center py-16">
      {art ? <Art name={art} /> : null}
      <h1 className="font-display text-[40px] font-extrabold leading-[0.95] text-primary">
        {title}
      </h1>
      <p className="mt-3 text-[17px] leading-snug text-secondary">{body}</p>
      {children}
    </div>
  );
}

function BackIcon() {
  return (
    <svg
      width="18"
      height="18"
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

function CloseIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
