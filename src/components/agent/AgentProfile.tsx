"use client";

import { Scene } from "@/components/Scene";
import Image from "next/image";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import type { AgentListing, AgentPage } from "@/lib/agent";
import { photo, sizeLabel, whatsappText } from "@/lib/agent";

const AgentMap = dynamic(() => import("./AgentMap").then((m) => m.AgentMap), {
  ssr: false,
  loading: () => <div className="h-[270px] bg-[#c9bfae] sm:mt-6 sm:rounded-t-[32px]" />,
});

type Props = {
  agentName: string;
  firstName: string;
  avatarUrl?: string;
  listings: AgentListing[];
  link: { label: string; url: string };
};

type ProfileProps = Props & {
  titleLabel: string;
  verified: boolean;
  verifiedLabel: string;
  company?: AgentPage["company"];
  replyLabel?: string;
  bio?: string;
  /** Server stats, e.g. [{value:"5", label:"live listings"}]. */
  stats: { value: string; label: string }[];
  introVideo?: { url: string };
  whatsappUrl?: string;
};

const SHOWN = 6;

/** Everything interactive on the agent page, top to bottom: the map
 *  header, who they are (with the intro-video ring), how to reach them,
 *  their bio, and their listings with filters. One client island so the
 *  map, the tiles and the Message button all open the same sheet. */
export function AgentProfile(props: ProfileProps) {
  const { firstName, listings, avatarUrl, agentName, company } = props;
  const [sheet, setSheet] = useState<"message" | "share" | "video" | null>(null);
  const [about, setAbout] = useState<string>("");
  const [filter, setFilter] = useState("all");
  const [showAll, setShowAll] = useState(false);
  // One contact button at a time: the pinned bar appears only once the
  // contact card has scrolled away.
  const contactRef = useRef<HTMLElement>(null);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    const el = contactRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setPinned(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const ask = (id: string) => {
    setAbout(id);
    setSheet("message");
  };

  // TODO(backend): filters and paging belong on the agent listings
  // endpoint (counts in SQL) once an agent has more than a page of plots.
  const filters = useMemo(() => {
    const count = (f: (l: AgentListing) => boolean) => listings.filter(f).length;
    const states = [...new Set(listings.map((l) => l.state).filter((s): s is string => !!s))];
    const out: { id: string; label: string; n: number; test: (l: AgentListing) => boolean }[] = [
      { id: "all", label: "All", n: listings.length, test: () => true },
    ];
    if (states.length > 1)
      states.forEach((st) => out.push({ id: `state:${st}`, label: st, n: count((l) => l.state === st), test: (l) => l.state === st }));
    const land = count((l) => l.type_slug !== "house");
    if (land && land < listings.length) {
      out.push({ id: "land", label: "Land", n: land, test: (l) => l.type_slug !== "house" });
      out.push({ id: "house", label: "Homes", n: listings.length - land, test: (l) => l.type_slug === "house" });
    }
    const plans = count((l) => !!l.has_payment_plan);
    if (plans) out.push({ id: "plan", label: "Payment plan", n: plans, test: (l) => !!l.has_payment_plan });
    return out;
  }, [listings]);
  const active = filters.find((f) => f.id === filter) ?? filters[0];
  const shown = listings.filter(active.test);
  const visible = showAll ? shown : shown.slice(0, SHOWN);

  return (
    <>
      <AgentMap listings={listings} title={`${props.agentName} · properties`} onAsk={ask} />

      <section className="relative z-[3] -mt-16 flex flex-col items-center px-5 text-center">
        <button
          type="button"
          disabled={!props.introVideo}
          onClick={() => setSheet("video")}
          aria-label={props.introVideo ? `Play ${firstName}'s intro video` : agentName}
          className="group relative rounded-full transition-transform active:scale-[0.97] disabled:active:scale-100"
        >
          {props.introVideo ? <span className="agent-ring absolute -inset-[4px] rounded-full" aria-hidden="true" /> : null}
          {avatarUrl ? (
            <Image
              src={avatarUrl}
              alt={agentName}
              width={128}
              height={128}
              priority
              className="agent-photo relative h-32 w-32 rounded-full border-[4px] border-canvas bg-border-rule object-cover"
            />
          ) : (
            <span className="relative block h-32 w-32 rounded-full border-[4px] border-canvas bg-border-rule" />
          )}
          {props.introVideo ? (
            <span className="agent-rise absolute -bottom-2 left-1/2 flex h-8 -translate-x-1/2 items-center gap-1.5 rounded-full border-[3px] border-canvas bg-[#222] px-3 font-interactive text-[13px] font-semibold text-white [--i:3]">
              <PlayIcon /> Intro
            </span>
          ) : null}
          {props.verified ? (
            <span className="agent-tick absolute right-0.5 top-0.5 flex h-9 w-9 items-center justify-center rounded-full border-[3px] border-canvas bg-[#1A5C38] text-white">
              <Tick size={15} />
            </span>
          ) : null}
        </button>
        <h1 className="agent-rise mt-5 font-display text-[40px] font-extrabold leading-[0.95] tracking-[-0.02em] text-primary text-balance [--i:0]">
          {agentName}
        </h1>
        <p className="agent-rise mt-2 text-[15px] text-secondary [--i:1]">{props.titleLabel}</p>
        {props.verified ? (
          <p className="agent-rise mt-2 flex items-center gap-1.5 text-sm font-bold text-[#1A5C38] [--i:2]">
            <Tick size={14} /> {props.verifiedLabel}
          </p>
        ) : null}
        {props.stats.length ? (
          <p className="agent-rise mt-1 text-sm text-secondary [--i:3]">
            {props.stats.map((st) => `${st.value} ${st.label}`).join(" · ")}
          </p>
        ) : null}
      </section>

      <section ref={contactRef} className="mx-5 mt-6 rounded-3xl border border-border-rule bg-white p-4" aria-label="Contact">
        <div className="flex gap-2">
          <button type="button" onClick={() => ask("")} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#222] font-interactive text-[15px] font-semibold text-white transition-transform active:scale-[0.97]">
            <WhatsAppIcon /> WhatsApp
          </button>
          <button type="button" onClick={() => setSheet("share")} className="flex h-12 items-center justify-center gap-2 rounded-full border border-primary/25 px-5 font-interactive text-[15px] font-semibold text-primary transition-transform active:scale-[0.97]">
            <QrIcon /> Share
          </button>
        </div>
        <ul className="mt-3 divide-y divide-border-rule text-left text-[14px]">
          {props.replyLabel ? <ContactRow icon={<ClockIcon />} text={props.replyLabel} /> : null}
          {company ? (
            <ContactRow
              icon={company.logo_url ? <Image src={company.logo_url} alt="" width={20} height={20} className="h-5 w-5 rounded-full object-cover" /> : <ShieldIcon />}
              text={company.name}
              seal={company.verified}
              sub={company.verified ? "Checked against the CAC register" : undefined}
            />
          ) : null}
          <ContactRow icon={<LinkIcon />} text={props.link.label} />
        </ul>
      </section>

      <section className="mx-5 mt-3 flex gap-3 rounded-3xl bg-[#222] px-5 py-4 text-white" aria-label="Before you pay">
        <ShieldIcon />
        <p className="text-[15px] leading-snug">
          <b className="block text-[17px]">Don’t send money before you check.</b>
          <span className="text-white/80">No inspection fees. See the papers and the plot first.</span>
        </p>
      </section>

      {props.bio ? (
        <section className="px-5 pt-8">
          <h2 className="font-display text-[26px] font-extrabold leading-none text-primary">About {firstName}</h2>
          <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-[#3a3a3a]">{props.bio}</p>
        </section>
      ) : null}

      <section className="pt-8">
        <h2 className="px-5 font-display text-[26px] font-extrabold leading-none text-primary">Listings</h2>
        {listings.length === 0 ? (
          <div className="px-5 pt-6 text-center">
            <Scene name="agent_no_listings" className="mx-auto block" />
            <p className="mt-4 font-display text-[22px] font-extrabold leading-tight text-primary">No properties up yet</p>
            <p className="mx-auto mt-1 max-w-[280px] text-[15px] leading-snug text-secondary">
              {firstName} is adding listings. Message them on WhatsApp to ask what they have.
            </p>
          </div>
        ) : null}
        <div className="mt-4 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]" role="group" aria-label="Filter listings">
          {listings.length === 0 ? null : filters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={f.id === active.id}
              onClick={() => {
                setFilter(f.id);
                setShowAll(false);
              }}
              className={`flex h-11 flex-none items-center gap-1.5 rounded-full border px-4 font-interactive text-sm font-semibold transition-[background-color,color,border-color,transform] duration-200 active:scale-[0.96] ${f.id === active.id ? "border-[#222] bg-[#222] text-white" : "border-primary/20 bg-white text-primary"}`}
            >
              {f.label} <span className={f.id === active.id ? "text-white/70" : "text-secondary"}>{f.n}</span>
            </button>
          ))}
        </div>
        <ul key={active.id} className="mt-4 grid grid-cols-2 gap-3 px-5">
          {visible.map((l, i) => (
            <li key={l.id} className="agent-tile min-w-0" style={{ "--i": i } as React.CSSProperties}>
              <ListingTile listing={l} onAsk={() => ask(l.id)} />
            </li>
          ))}
        </ul>
        {shown.length > visible.length ? (
          <button type="button" onClick={() => setShowAll(true)} className="mx-5 mt-4 h-12 w-[calc(100%-2.5rem)] rounded-full border border-primary/25 font-interactive text-[15px] font-semibold text-primary">
            Show all {shown.length}
          </button>
        ) : null}
      </section>

      <div
        aria-hidden={!pinned}
        inert={!pinned}
        className={`fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-canvas via-canvas/95 to-transparent px-5 pb-5 pt-6 transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:translate-y-0 ${pinned ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0"}`}
      >
        <div className="mx-auto max-w-[440px]">
          <button
            type="button"
            onClick={() => ask("")}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-[#222] font-interactive text-base font-semibold text-white shadow-[0_10px_30px_rgba(9,5,3,0.18)] transition-transform active:scale-[0.98]"
          >
            <WhatsAppIcon /> WhatsApp {firstName}
          </button>
        </div>
      </div>

      {sheet === "message" ? (
        <WhatsAppSheet {...props} about={about} onClose={() => setSheet(null)} />
      ) : null}
      {sheet === "share" ? <ShareSheet link={props.link} onClose={() => setSheet(null)} /> : null}
      {sheet === "video" && props.introVideo ? (
        <VideoSheet video={props.introVideo} firstName={firstName} onClose={() => setSheet(null)} onMessage={() => ask("")} />
      ) : null}
    </>
  );
}

function ContactRow({ icon, text, sub, seal }: { icon: React.ReactNode; text: string; sub?: string; seal?: boolean }) {
  return (
    <li className="flex min-h-12 items-center gap-3 py-2.5">
      <span className="flex w-6 flex-none justify-center text-primary">{icon}</span>
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 font-bold text-primary">
          <span className="truncate">{text}</span>
          {seal ? <GoldSeal /> : null}
        </span>
        {sub ? <span className="block text-[13px] text-secondary">{sub}</span> : null}
      </span>
    </li>
  );
}

/** The verified-company seal (DESIGN.md: gold appears nowhere else). */
function GoldSeal() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" className="flex-none" role="img" aria-label="Verified company">
      <path
        fill="#B8860B"
        d="M12 1.5l2.4 1.8 3-.2 1 2.8 2.6 1.6-.7 2.9 1.2 2.7-2.2 2 .1 3-2.9.8-1.5 2.6-2.9-.8L12 22.5l-2.1-2.1-2.9.8-1.5-2.6-2.9-.8.1-3-2.2-2 1.2-2.7-.7-2.9 2.6-1.6 1-2.8 3 .2z"
      />
      <path d="M7.8 12.2l2.8 2.8 5.6-5.8" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function VideoSheet({
  video, firstName, onClose, onMessage,
}: { video: { url: string }; firstName: string; onClose: () => void; onMessage: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={`${firstName}'s intro`} className="fixed inset-0 z-50 flex flex-col bg-black">
      <video src={video.url} autoPlay playsInline controls preload="metadata" className="min-h-0 flex-1 object-contain" />
      <button type="button" onClick={onClose} aria-label="Close video" className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-primary">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
      <div className="px-5 pb-6 pt-3">
        <button type="button" onClick={onMessage} className="mx-auto flex h-14 w-full max-w-[440px] items-center justify-center gap-2 rounded-full bg-white font-extrabold text-primary">
          <WhatsAppIcon /> WhatsApp {firstName}
        </button>
      </div>
    </div>
  );
}

function ListingTile({ listing: l, onAsk }: { listing: AgentListing; onAsk: () => void }) {
  const src = photo(l);
  return (
    <article className="flex h-full flex-col">
      <div className="relative aspect-[4/5] overflow-hidden rounded-3xl bg-[#e9e4dc]">
        {src ? (
          <Image src={src} alt={l.title ?? "Listing photo"} fill sizes="(max-width: 480px) 50vw, 220px" className="object-cover" />
        ) : null}
        <span className="absolute bottom-3 left-3 rounded-full bg-white px-3 py-1 font-display text-lg font-extrabold leading-tight text-primary">
          {l.price_label}
        </span>
        {l.has_payment_plan ? (
          <span className="absolute left-3 top-3 rounded-full bg-[#222]/85 px-2.5 py-1 text-[13px] font-bold text-white">
            Payment plan
          </span>
        ) : null}
      </div>
      <p className="mt-2 truncate text-[15px] font-bold text-primary">{l.place_label}</p>
      <p className="truncate text-[13px] text-secondary">
        {[sizeLabel(l), l.certificate_label].filter(Boolean).join(" · ")}
      </p>
      <button
        type="button"
        onClick={onAsk}
        className="mt-1 min-h-11 self-start text-left text-sm font-bold text-primary underline decoration-border-rule underline-offset-4"
      >
        Ask about this plot
      </button>
    </article>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const close = useCallback(() => {
    setClosing(true);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(onClose, reduce ? 120 : 180);
  }, [onClose]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    ref.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);
  return (
    <div
      data-closing={closing || undefined}
      className="agent-scrim fixed inset-0 z-30 flex items-end justify-center bg-[rgba(9,5,3,0.45)] sm:items-center"
      onClick={close}
    >
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-closing={closing || undefined}
        onClick={(e) => e.stopPropagation()}
        className="agent-sheet relative max-h-[92vh] w-full max-w-[480px] overflow-y-auto rounded-t-3xl bg-canvas px-6 pb-8 pt-6 outline-none sm:rounded-3xl"
      >
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full text-primary hover:bg-border-rule"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        {children}
      </div>
    </div>
  );
}

function WhatsAppSheet({
  firstName, listings, about, link, whatsappUrl, onClose,
}: Props & { about: string; whatsappUrl?: string; onClose: () => void }) {
  const picked = listings.find((l) => l.id === about);
  const text = whatsappText(firstName, link.url, picked);
  const href = whatsappUrl ? `${whatsappUrl}${whatsappUrl.includes("?") ? "&" : "?"}text=${encodeURIComponent(text)}` : undefined;
  return (
    <Sheet title="Before you pay anything" onClose={onClose}>
      <h2 className="pr-12 font-display text-[32px] font-extrabold leading-[0.95] tracking-[-0.02em] text-primary">
        Before you pay anything
      </h2>
      <ol className="mt-5 flex flex-col gap-3">
        {RULES.map((r, i) => (
          <li key={r.title} className="agent-tile flex gap-3" style={{ "--i": i } as React.CSSProperties}>
            <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[#222] font-interactive text-[13px] font-semibold text-white">
              {i + 1}
            </span>
            <span>
              <span className="block text-[16px] font-extrabold leading-snug text-primary">{r.title}</span>
              <span className="block text-sm text-secondary">{r.body}</span>
            </span>
          </li>
        ))}
      </ol>

      <p className="mt-6 text-[13px] font-bold text-secondary">Your first message</p>
      <p className="mt-1.5 whitespace-pre-line rounded-2xl rounded-tl-md bg-white px-4 py-3 text-[15px] leading-relaxed text-primary shadow-[0_1px_0_rgba(9,5,3,0.06)] ring-1 ring-border-rule [overflow-wrap:anywhere]">
        {text}
      </p>

      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener"
          onClick={onClose}
          className="mt-5 flex h-14 items-center justify-center gap-2 rounded-full bg-[#222] font-interactive text-base font-semibold text-white transition-transform active:scale-[0.98]"
        >
          <WhatsAppIcon /> Open WhatsApp
        </a>
      ) : (
        <>
          <button type="button" disabled className="mt-5 flex h-14 w-full items-center justify-center gap-2 rounded-full bg-[#222] font-interactive text-base font-semibold text-white opacity-60">
            <WhatsAppIcon /> Open WhatsApp
          </button>
          <p className="mt-2 text-center text-[13px] text-secondary">
            Preview: this opens WhatsApp with {firstName}’s verified number once agent pages go live.
          </p>
        </>
      )}
      <p className="mt-4 text-center text-[13px] leading-snug text-secondary">
        Terrain checked {firstName}’s identity. Terrain doesn’t hold money or check every title.
      </p>
    </Sheet>
  );
}

// The rules a buyer must hear before the chat leaves Terrain.
const RULES = [
  { title: "Never pay to “hold” a plot.", body: "No inspection fees, no deposits before you’ve seen it." },
  { title: "See the papers, and get them checked.", body: "Ask for the C of O or deed. A lawyer can confirm it at the land registry." },
  { title: "Visit the plot before you pay.", body: "Go yourself or send someone you trust. Pay a company account, never a personal one." },
];

function ShareSheet({ link, onClose }: { link: Props["link"]; onClose: () => void }) {
  const [svg, setSvg] = useState("");
  const [copied, setCopied] = useState<boolean | null>(null);
  useEffect(() => {
    QRCode.toString(link.url, { type: "svg", margin: 0, color: { dark: "#090503", light: "#00000000" } }).then(setSvg);
  }, [link.url]);
  return (
    <Sheet title="Share this page" onClose={onClose}>
      <h2 className="font-display text-[28px] font-extrabold leading-none text-primary">Share this page</h2>
      <div className="mx-auto mt-6 w-56 rounded-3xl bg-white p-5 shadow-[0_8px_30px_rgba(9,5,3,0.08)]">
        <div className="aspect-square w-full" aria-label={`QR code for ${link.label}`} role="img" dangerouslySetInnerHTML={{ __html: svg }} />
      </div>
      <p className="mt-4 text-center font-display text-2xl font-extrabold text-primary">{link.label}</p>
      <p className="mt-1 text-center text-sm text-secondary">Send it to family, or print it on flyers and site boards.</p>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link.url);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
        className="mt-6 h-14 w-full rounded-full bg-[#222] font-extrabold text-white"
      >
        {copied ? "Link copied" : "Copy link"}
      </button>
      {copied === false ? (
        <p className="mt-2 text-center text-[13px] text-secondary">Couldn’t copy. Press and hold the link above to copy it.</p>
      ) : null}
    </Sheet>
  );
}

function WhatsAppIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2c0 1.3.9 2.5 1 2.7.2.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
    </svg>
  );
}

function QrIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 14h3v3M21 14v7h-7" />
    </svg>
  );
}

export function ShieldIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" className="mt-0.5 flex-none" aria-hidden="true">
      <path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z" />
    </svg>
  );
}

function Tick({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7 4l13 8-13 8z" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </svg>
  );
}
