"use client";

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
  reversePlace,
  uploadFile,
  type Eligibility,
  type ListingRules,
  type Place,
  type Taxonomy,
  type VideoImportConfig,
} from "@/lib/agentListing";

const PinMap = dynamic(() => import("./PinMap").then((m) => m.PinMap), {
  ssr: false,
  loading: () => (
    <div className="h-[52dvh] min-h-[320px] animate-pulse rounded-3xl bg-[#e8e4dc]" />
  ),
});

// The app's listing wizard (terra-land lib/screens/d1_v2), one question at a
// time, for an independent agent on the web. It sends to the agent's own
// route, POST /v1/agent/listings, which holds it for Terrain's review.

type Media = {
  id: string;
  name: string;
  url?: string;
  preview?: string;
  video: boolean;
  progress: number;
  error?: string;
};
type Plan = { months: number; deposit: string };
type Draft = {
  clientDraftId: string;
  kind: "land" | "house" | "";
  subtype: string;
  media: Media[];
  pin: { lng: number; lat: number } | null;
  place: Place | null;
  size: string;
  unit: "plots" | "sqm" | "acres" | "hectares";
  price: string;
  negotiable: boolean;
  bestPrice: string;
  plans: Plan[];
  certificate: string;
  docs: Media[];
  title: string;
  description: string;
};

const STORE = "terra_agent_listing_draft";
const STEPS = [
  "What",
  "Photos",
  "Where",
  "Size & price",
  "Payment plan",
  "Title document",
  "Review",
] as const;
// Mirrors the upload caps in terra-backend internal/upload/presign.go.
// TODO(backend): serve these in /v1/listings/rules.
const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

const fresh = (): Draft => ({
  clientDraftId: crypto.randomUUID(),
  kind: "",
  subtype: "",
  media: [],
  pin: null,
  place: null,
  size: "",
  unit: "plots",
  price: "",
  negotiable: true,
  bestPrice: "",
  plans: [],
  certificate: "",
  docs: [],
  title: "",
  description: "",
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
        saved
          ? {
              ...saved,
              media: saved.media.filter((m) => m.url),
              docs: saved.docs.filter((m) => m.url),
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
        .map((m) => ({ ...m, preview: m.video ? undefined : m.url })),
      docs: draft.docs.filter((m) => m.url),
    };
    localStorage.setItem(STORE, JSON.stringify(keep));
  }, [draft, done]);

  const set = (patch: Partial<Draft>) =>
    setDraft((d) => (d ? { ...d, ...patch } : d));

  if (gate === "loading" || !draft || !rules || !taxonomy)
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
            className="mt-6 flex h-14 w-full items-center justify-center rounded-full bg-[#222] font-interactive text-base font-semibold text-white"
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
  if (done) {
    return (
      <Shell>
        <Notice
          title="Sent for review"
          body="Terrain checks every listing before buyers see it. It shows on your page once it’s approved."
        >
          <button
            type="button"
            onClick={() => {
              setDraft(fresh());
              setStep(0);
              setDone(false);
            }}
            className="mt-6 flex h-14 w-full items-center justify-center rounded-full bg-[#222] font-interactive text-base font-semibold text-white"
          >
            Add another listing
          </button>
        </Notice>
      </Shell>
    );
  }

  const type = taxonomy.types.find((t) => t.slug === draft.kind);
  const subtypeName =
    type?.subtypes.find((s) => s.slug === draft.subtype)?.name ?? "";
  const stills = draft.media.filter((m) => m.url && !m.video).length;
  const uploading =
    draft.media.some((m) => !m.url && !m.error) ||
    draft.docs.some((m) => !m.url && !m.error);
  const sizeSqm =
    Number(draft.size || 0) *
    { plots: rules.plot_sqm, sqm: 1, acres: 4046.86, hectares: 10000 }[
      draft.unit
    ];
  const price = Number(draft.price || 0);

  // The step's gate, as the hint shown under Continue; "" = can continue.
  const blocker = [
    !draft.kind || !draft.subtype ? "Pick what you’re listing." : "",
    uploading
      ? "Wait for the uploads to finish."
      : stills < rules.min_photos
        ? `Add at least ${rules.min_photos} photos.`
        : "",
    !draft.pin ? "Move the map until the pin is on the property." : "",
    !(sizeSqm > 0)
      ? "Enter the size."
      : price < rules.min_price_naira
        ? `The minimum price is ${naira(String(rules.min_price_naira))}.`
        : draft.negotiable && draft.bestPrice && Number(draft.bestPrice) > price
          ? "Your best price can’t be more than the asking price."
          : "",
    draft.plans.some(
      (p) =>
        !(
          Number(p.deposit) >= 0 &&
          p.deposit !== "" &&
          Number(p.deposit) < price
        ),
    )
      ? "A deposit must be less than the price."
      : new Set(draft.plans.map((p) => p.months)).size !== draft.plans.length
        ? "Each payment plan needs a different length."
        : "",
    !draft.certificate
      ? "Pick the title document."
      : uploading
        ? "Wait for the upload to finish."
        : !draft.docs.some((d) => d.url)
          ? "Add a photo or scan of the title document."
          : "",
    draft.description.trim().length < rules.about_min_chars
      ? `Describe the property in at least ${rules.about_min_chars} characters.`
      : "",
  ][step];

  const autoTitle = [subtypeName, draft.place?.city && `in ${draft.place.city}`]
    .filter(Boolean)
    .join(" ");

  const submit = async () => {
    setSending(true);
    setError("");
    try {
      await createAgentListing({
        client_draft_id: draft.clientDraftId,
        // TODO(backend): title the listing server-side when it's left blank, as the app does.
        title: draft.title.trim() || autoTitle,
        description: draft.description.trim(),
        type_slug: draft.kind,
        subtype_slug: draft.subtype,
        property_type: draft.subtype,
        listing_kind: draft.kind === "land" ? "land" : "property",
        price,
        size_sqm: Math.round(sizeSqm * 100) / 100,
        longitude: draft.pin!.lng,
        latitude: draft.pin!.lat,
        address: draft.place?.address || "Pin location",
        city: draft.place?.city ?? "",
        state: draft.place?.state ?? "",
        certificate_type: draft.certificate,
        image_urls: draft.media.flatMap((m) => (m.url ? [m.url] : [])),
        document_urls: draft.docs.flatMap((m) => (m.url ? [m.url] : [])),
        payment_plans: draft.plans.map((p) => ({
          duration_months: p.months,
          deposit_naira: Number(p.deposit),
        })),
        negotiable: draft.negotiable,
        ...(draft.negotiable && Number(draft.bestPrice) > 0
          ? { best_price: Number(draft.bestPrice) }
          : {}),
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
            {step + 1} of {STEPS.length} · {STEPS[step]}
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
            <Question title="What are you listing?" />
            <div className="grid grid-cols-2 gap-3">
              {taxonomy.types.map((t) => (
                <Choice
                  key={t.slug}
                  active={draft.kind === t.slug}
                  onClick={() =>
                    set({ kind: t.slug as Draft["kind"], subtype: "" })
                  }
                  big
                >
                  {t.name}
                </Choice>
              ))}
            </div>
            {type ? (
              <>
                <p className="mb-3 mt-7 text-[15px] font-bold text-primary">
                  What kind?
                </p>
                <div className="flex flex-wrap gap-2">
                  {type.subtypes.map((s) => (
                    <Choice
                      key={s.slug}
                      active={draft.subtype === s.slug}
                      onClick={() => set({ subtype: s.slug })}
                    >
                      {s.name}
                    </Choice>
                  ))}
                </div>
              </>
            ) : null}
          </>
        ) : null}

        {step === 1 ? (
          <PhotosStep
            draft={draft}
            setDraft={setDraft}
            rules={rules}
            importCfg={importCfg}
            isLand={draft.kind === "land"}
          />
        ) : null}

        {step === 2 ? (
          <>
            <Question
              title={`Where is your ${draft.kind === "land" ? "plot" : "home"}?`}
              hint="Move the map until the pin sits on it."
            />
            <PinMap
              initial={draft.pin}
              onPin={(p) => {
                set({ pin: { lng: p.lng, lat: p.lat } });
                reversePlace(p.lng, p.lat)
                  .then((place) => place && set({ place }))
                  .catch(() => {});
              }}
            />
            <p className="mt-3 min-h-6 text-[15px] text-primary">
              {draft.place?.address ?? ""}
            </p>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <Question title="How much, and how big?" />
            <Label>Size</Label>
            <div className="flex gap-2">
              <input
                inputMode="decimal"
                value={draft.size}
                onChange={(e) =>
                  set({ size: e.target.value.replace(/[^\d.]/g, "") })
                }
                placeholder="0"
                className={`${INPUT} min-w-0 flex-1`}
                aria-label="Size"
              />
              <select
                value={draft.unit}
                onChange={(e) => set({ unit: e.target.value as Draft["unit"] })}
                className={`${INPUT} w-36 flex-none px-3`}
                aria-label="Unit"
              >
                <option value="plots">Plots</option>
                <option value="sqm">sqm</option>
                <option value="acres">Acres</option>
                <option value="hectares">Hectares</option>
              </select>
            </div>
            {draft.unit === "plots" ? (
              <p className="mt-1.5 text-[13px] text-secondary">
                A plot is {rules.plot_sqm} sqm.
              </p>
            ) : null}
            <Label>Asking price</Label>
            <input
              inputMode="numeric"
              value={naira(draft.price)}
              onChange={(e) => set({ price: digits(e.target.value) })}
              placeholder="₦0"
              className={`${INPUT} w-full`}
              aria-label="Asking price"
            />
            <label className="mt-5 flex min-h-12 items-center justify-between gap-4 rounded-2xl border border-border-rule bg-white px-4 py-3">
              <span>
                <span className="block text-[15px] font-bold text-primary">
                  Open to offers
                </span>
                <span className="block text-[13px] text-secondary">
                  {draft.negotiable
                    ? "Buyers can message you to negotiate."
                    : "Buyers see this as your final price."}
                </span>
              </span>
              <input
                type="checkbox"
                checked={draft.negotiable}
                onChange={(e) => set({ negotiable: e.target.checked })}
                className="h-6 w-6 accent-[#222]"
              />
            </label>
            {draft.negotiable ? (
              <>
                <Label>Best price (private)</Label>
                <input
                  inputMode="numeric"
                  value={naira(draft.bestPrice)}
                  onChange={(e) => set({ bestPrice: digits(e.target.value) })}
                  placeholder="Optional"
                  className={`${INPUT} w-full`}
                  aria-label="Best price"
                />
                <p className="mt-1.5 text-[13px] text-secondary">
                  Private. Never shown to buyers.
                </p>
              </>
            ) : null}
          </>
        ) : null}

        {step === 4 ? (
          <>
            <Question
              title="Offer a payment plan?"
              hint="Optional. Buyers filter for plots they can pay in parts."
            />
            <div className="flex flex-col gap-4">
              {draft.plans.map((p, i) => (
                <div
                  key={i}
                  className="rounded-3xl border border-border-rule bg-white p-4"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-[15px] font-bold text-primary">
                      Plan {i + 1}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        set({ plans: draft.plans.filter((_, j) => j !== i) })
                      }
                      className="min-h-11 px-2 text-[13px] font-bold text-secondary underline"
                    >
                      Remove
                    </button>
                  </div>
                  <p className="mb-2 mt-2 text-[13px] font-bold text-secondary">
                    Pay over
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {rules.payment_plans.durations.map((m) => (
                      <Choice
                        key={m}
                        active={p.months === m}
                        onClick={() =>
                          set({
                            plans: draft.plans.map((q, j) =>
                              j === i ? { ...q, months: m } : q,
                            ),
                          })
                        }
                      >
                        {m} months
                      </Choice>
                    ))}
                  </div>
                  <p className="mb-2 mt-4 text-[13px] font-bold text-secondary">
                    Deposit
                  </p>
                  <input
                    inputMode="numeric"
                    value={naira(p.deposit)}
                    onChange={(e) =>
                      set({
                        plans: draft.plans.map((q, j) =>
                          j === i
                            ? { ...q, deposit: digits(e.target.value) }
                            : q,
                        ),
                      })
                    }
                    placeholder="₦0"
                    className={`${INPUT} w-full`}
                    aria-label={`Plan ${i + 1} deposit`}
                  />
                  {price ? (
                    <div className="mt-2 flex gap-2">
                      {rules.payment_plans.deposit_percents.map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() =>
                            set({
                              plans: draft.plans.map((q, j) =>
                                j === i
                                  ? {
                                      ...q,
                                      deposit: String(
                                        Math.round((price * pct) / 100),
                                      ),
                                    }
                                  : q,
                              ),
                            })
                          }
                          className="min-h-11 rounded-full border border-border-rule bg-white px-4 font-interactive text-[13px] font-semibold text-primary"
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
              {draft.plans.length < rules.payment_plans.max_plans ? (
                <button
                  type="button"
                  onClick={() => {
                    const used = new Set(draft.plans.map((p) => p.months));
                    const months =
                      rules.payment_plans.durations.find((m) => !used.has(m)) ??
                      rules.payment_plans.durations[0];
                    set({ plans: [...draft.plans, { months, deposit: "" }] });
                  }}
                  className="flex h-14 items-center justify-center rounded-full border border-dashed border-[#222]/40 font-interactive text-base font-semibold text-primary"
                >
                  {draft.plans.length
                    ? "Add another plan"
                    : "Add a payment plan"}
                </button>
              ) : null}
            </div>
          </>
        ) : null}

        {step === 5 ? (
          <>
            <Question
              title="Which title document does it have?"
              hint="Pick the document type, then attach a clear photo or PDF."
            />
            <div className="flex flex-col gap-2">
              {rules.title_documents.map((d) => (
                <Choice
                  key={d.key}
                  active={draft.certificate === d.key}
                  onClick={() => set({ certificate: d.key })}
                  wide
                >
                  <span className="block font-bold">{d.label}</span>
                  {d.about ? (
                    <span className="mt-0.5 block text-[13px] font-normal opacity-75">
                      {d.about}
                    </span>
                  ) : null}
                </Choice>
              ))}
            </div>
            <Uploader
              label="Add the document"
              accept="image/jpeg,image/png,application/pdf"
              purpose="title_document"
              items={draft.docs}
              onChange={(docs) =>
                setDraft((d) => (d ? { ...d, docs: docs(d.docs) } : d))
              }
              max={10}
            />
          </>
        ) : null}

        {step === 6 ? (
          <>
            <Question
              title="One last look"
              hint="Terrain reviews it before buyers see it."
            />
            <Label>Title</Label>
            <input
              value={draft.title}
              onChange={(e) => set({ title: e.target.value })}
              placeholder={autoTitle || "Title"}
              className={`${INPUT} w-full`}
              aria-label="Title"
            />
            <p className="mt-1.5 text-[13px] text-secondary">
              Leave blank to use “{autoTitle}”.
            </p>
            <Label>About this property</Label>
            <textarea
              value={draft.description}
              onChange={(e) => set({ description: e.target.value })}
              rows={6}
              placeholder="Tell buyers what makes it worth it: the road in, the neighbours, what’s nearby."
              className={`${INPUT} h-auto w-full py-3 leading-relaxed`}
              aria-label="About this property"
            />
            <p className="mt-1.5 text-[13px] text-secondary">
              No phone numbers or links: buyers reach you through your page.
            </p>
            <dl className="mt-6 divide-y divide-border-rule rounded-3xl border border-border-rule bg-white px-4">
              {(
                [
                  ["What", subtypeName, 0],
                  [
                    "Photos",
                    `${draft.media.filter((m) => m.url).length} added`,
                    1,
                  ],
                  ["Where", draft.place?.address ?? "Pin dropped", 2],
                  ["Size", `${draft.size} ${draft.unit}`, 3],
                  ["Price", naira(draft.price), 3],
                  [
                    "Payment plan",
                    draft.plans.length
                      ? draft.plans.map((p) => `${p.months} months`).join(", ")
                      : "None",
                    4,
                  ],
                  [
                    "Title document",
                    rules.title_documents.find(
                      (d) => d.key === draft.certificate,
                    )?.label ?? "",
                    5,
                  ],
                ] as const
              ).map(([k, v, to]) => (
                <div
                  key={k}
                  className="flex items-center justify-between gap-4 py-3"
                >
                  <dt className="text-[13px] font-bold text-secondary">{k}</dt>
                  <dd className="flex min-w-0 items-center gap-2 text-right text-[15px] text-primary">
                    <span className="truncate">{v}</span>
                    <button
                      type="button"
                      onClick={() => setStep(to)}
                      className="min-h-11 flex-none px-1 text-[13px] font-bold underline"
                    >
                      Edit
                    </button>
                  </dd>
                </div>
              ))}
            </dl>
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
            className="flex h-14 w-full items-center justify-center rounded-full bg-[#222] font-interactive text-base font-semibold text-white transition-[opacity,transform] active:scale-[0.98] disabled:opacity-40"
          >
            {last
              ? sending
                ? "Sending…"
                : "Send for review"
              : step === 4 && !draft.plans.length
                ? "Skip"
                : "Continue"}
          </button>
        </div>
      </footer>
    </Shell>
  );
}

function PhotosStep({
  draft,
  setDraft,
  rules,
  importCfg,
  isLand,
}: {
  draft: Draft;
  setDraft: React.Dispatch<React.SetStateAction<Draft | null>>;
  rules: ListingRules;
  importCfg: VideoImportConfig;
  isLand: boolean;
}) {
  const [link, setLink] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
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
    <>
      <Question
        title="Show buyers the property"
        hint={
          isLand
            ? "Daylight, the whole plot, its beacons, and the road in."
            : "Daylight, the front of the house, then each room."
        }
      />
      {importCfg.enabled && !full ? (
        <div className="mb-5 rounded-3xl bg-[#222] p-4 text-white">
          <p className="flex items-center gap-2 text-[15px] font-bold">
            <LinkIcon />{" "}
            {importCfg.label || "Bring in a video from Instagram or TikTok"}
          </p>
          {importCfg.hint ? (
            <p className="mt-1 text-[13px] text-white/75">{importCfg.hint}</p>
          ) : null}
          <div className="mt-3 flex gap-2">
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              inputMode="url"
              placeholder={importCfg.field || "Paste the post’s link"}
              aria-label="Instagram or TikTok link"
              className="h-12 min-w-0 flex-1 rounded-full bg-white px-4 text-[15px] text-primary outline-none"
            />
            <button
              type="button"
              disabled={!link.trim() || importing}
              onClick={bringIn}
              className="h-12 flex-none rounded-full bg-white px-5 font-interactive text-sm font-semibold text-primary disabled:opacity-50"
            >
              {importing
                ? importCfg.importing || "Bringing it in…"
                : importCfg.action || "Bring in"}
            </button>
          </div>
          {importError ? (
            <p
              className="mt-2 text-[13px] font-bold text-[#FECDCA]"
              role="alert"
            >
              {importError}
            </p>
          ) : null}
        </div>
      ) : null}
      <Uploader
        label="Add photos or videos"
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
        At least {rules.min_photos} photos, up to {rules.max_photos} in all. The
        first is the cover.
      </p>
    </>
  );
}

/** A file picker that uploads as soon as files are chosen, with a bar per
 *  file and retry by removing and adding again. */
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
  purpose: "listing_media" | "title_document";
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

function Question({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-6">
      <h1 className="font-display text-[36px] font-extrabold leading-[0.95] tracking-[-0.02em] text-primary">
        {title}
      </h1>
      {hint ? (
        <p className="mt-2 text-[15px] leading-snug text-secondary">{hint}</p>
      ) : null}
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-2 mt-5 text-[13px] font-bold text-secondary">{children}</p>
  );
}

function Choice({
  active,
  onClick,
  children,
  big = false,
  wide = false,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  big?: boolean;
  wide?: boolean;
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
      } ${big ? "h-24 rounded-3xl text-xl" : wide ? "rounded-2xl px-4 py-3 text-left text-[15px]" : "min-h-11 rounded-full px-4 text-[15px]"}`}
    >
      {children}
    </button>
  );
}

function Notice({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col justify-center py-16">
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

function LinkIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </svg>
  );
}
