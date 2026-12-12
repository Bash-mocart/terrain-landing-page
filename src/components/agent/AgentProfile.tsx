"use client";

import Image from "next/image";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import type { AgentListing, AgentPage } from "@/lib/agent";
import { photo, sizeLabel } from "@/lib/agent";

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
  bio: string;
  bioIsSample: boolean;
  introVideo?: { url: string; isSample: boolean };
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
      <AgentMap listings={listings} onAsk={ask} />

      <section className="relative z-[3] -mt-16 flex flex-col items-center px-5 text-center">
        <button
          type="button"
          disabled={!props.introVideo}
          onClick={() => setSheet("video")}
          aria-label={props.introVideo ? `Play ${firstName}'s intro video` : agentName}
          className={`relative rounded-full ${props.introVideo ? "bg-[conic-gradient(#222,#c8a96a,#1A5C38,#222)] p-[3px]" : ""}`}
        >
          {avatarUrl ? (
            <Image src={avatarUrl} alt={agentName} width={128} height={128} priority className="h-32 w-32 rounded-full border-[4px] border-canvas object-cover" />
          ) : (
            <span className="block h-32 w-32 rounded-full border-[4px] border-canvas bg-[#e9e4dc]" />
          )}
          {props.introVideo ? (
            <span className="absolute -bottom-1 left-1/2 flex h-8 -translate-x-1/2 items-center gap-1.5 rounded-full border-[3px] border-canvas bg-[#222] px-3 text-xs font-extrabold text-white">
              <PlayIcon /> Intro
            </span>
          ) : null}
          {props.verified ? (
            <span className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full border-[3px] border-canvas bg-verified text-white">
              <Tick size={14} />
            </span>
          ) : null}
        </button>
        <h1 className="mt-4 font-display text-[38px] font-extrabold leading-none text-primary text-balance">{agentName}</h1>
        <p className="mt-1.5 text-[15px] text-secondary">{props.titleLabel}</p>
        {props.verified ? (
          <p className="mt-2 flex items-center gap-1.5 text-[13px] font-bold text-verified">
            <Tick size={13} /> {props.verifiedLabel}
          </p>
        ) : null}
      </section>

      <section className="mx-5 mt-6 rounded-3xl border border-border-rule bg-white p-4" aria-label="Contact">
        <div className="flex gap-2">
          <button type="button" onClick={() => ask("")} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#222] font-extrabold text-white">
            <ChatIcon /> Message
          </button>
          <button type="button" onClick={() => setSheet("share")} className="flex h-12 items-center justify-center gap-2 rounded-full border border-[#d9d2ca] px-5 font-extrabold text-primary">
            <QrIcon /> Share
          </button>
        </div>
        <ul className="mt-3 divide-y divide-border-rule text-left text-[14px]">
          {props.replyLabel ? <ContactRow icon={<ClockIcon />} text={props.replyLabel} /> : null}
          {company ? (
            <ContactRow
              icon={company.logo_url ? <Image src={company.logo_url} alt="" width={20} height={20} className="h-5 w-5 rounded-full object-cover" /> : <ShieldIcon />}
              text={company.name}
              sub={company.verified ? "Company checked against the CAC register" : undefined}
            />
          ) : null}
          <ContactRow icon={<LinkIcon />} text={props.link.label} />
        </ul>
      </section>

      <section className="px-5 pt-8">
        <h2 className="font-display text-[26px] font-extrabold leading-none text-primary">About {firstName}</h2>
        <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-[#3a3a3a]">{props.bio}</p>
        {props.bioIsSample ? <p className="mt-2 text-xs font-bold text-secondary">Sample bio · agents write their own</p> : null}
      </section>

      <section className="pt-8">
        <h2 className="px-5 font-display text-[26px] font-extrabold leading-none text-primary">Listings</h2>
        <div className="mt-4 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]" role="group" aria-label="Filter listings">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={f.id === active.id}
              onClick={() => {
                setFilter(f.id);
                setShowAll(false);
              }}
              className={`flex h-10 flex-none items-center gap-1.5 rounded-full border px-4 text-sm font-bold ${f.id === active.id ? "border-[#222] bg-[#222] text-white" : "border-[#d9d2ca] bg-white text-primary"}`}
            >
              {f.label} <span className={f.id === active.id ? "text-white/70" : "text-secondary"}>{f.n}</span>
            </button>
          ))}
        </div>
        <ul className="mt-4 grid grid-cols-2 gap-3 px-5">
          {visible.map((l) => (
            <li key={l.id} className="min-w-0">
              <ListingTile listing={l} onAsk={() => ask(l.id)} />
            </li>
          ))}
        </ul>
        {shown.length > visible.length ? (
          <button type="button" onClick={() => setShowAll(true)} className="mx-5 mt-4 h-12 w-[calc(100%-2.5rem)] rounded-full border border-[#d9d2ca] font-extrabold text-primary">
            Show all {shown.length}
          </button>
        ) : null}
      </section>

      <div className="fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-canvas via-canvas/95 to-transparent px-5 pb-5 pt-6">
        <div className="mx-auto max-w-[440px]">
          <button
            type="button"
            onClick={() => ask("")}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-[#222] text-base font-extrabold text-white shadow-[0_10px_30px_rgba(9,5,3,0.18)]"
          >
            <ChatIcon /> Message {firstName}
          </button>
        </div>
      </div>

      {sheet === "message" ? (
        <MessageSheet {...props} about={about} setAbout={setAbout} onClose={() => setSheet(null)} />
      ) : null}
      {sheet === "share" ? <ShareSheet link={props.link} onClose={() => setSheet(null)} /> : null}
      {sheet === "video" && props.introVideo ? (
        <VideoSheet video={props.introVideo} firstName={firstName} onClose={() => setSheet(null)} onMessage={() => ask("")} />
      ) : null}
    </>
  );
}

function ContactRow({ icon, text, sub }: { icon: React.ReactNode; text: string; sub?: string }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span className="flex w-5 flex-none justify-center text-primary">{icon}</span>
      <span className="min-w-0">
        <span className="block truncate font-bold text-primary">{text}</span>
        {sub ? <span className="block text-[12px] text-verified">{sub}</span> : null}
      </span>
    </li>
  );
}

function VideoSheet({
  video, firstName, onClose, onMessage,
}: { video: { url: string; isSample: boolean }; firstName: string; onClose: () => void; onMessage: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={`${firstName}'s intro`} className="fixed inset-0 z-50 flex flex-col bg-black">
      <video src={video.url} autoPlay playsInline controls className="min-h-0 flex-1 object-contain" />
      <button type="button" onClick={onClose} aria-label="Close video" className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-primary">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
      <div className="px-5 pb-6 pt-3">
        {video.isSample ? <p className="mb-3 text-center text-xs font-bold text-white/70">Preview: one of {firstName}’s listing videos stands in for the intro</p> : null}
        <button type="button" onClick={onMessage} className="mx-auto flex h-14 w-full max-w-[440px] items-center justify-center gap-2 rounded-full bg-white font-extrabold text-primary">
          <ChatIcon /> Message {firstName}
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
          <span className="absolute left-3 top-3 rounded-full bg-[#222]/85 px-2.5 py-1 text-[11px] font-bold text-white">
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
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    ref.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-[rgba(9,5,3,0.45)] sm:items-center" onClick={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-[480px] overflow-y-auto rounded-t-3xl bg-canvas px-6 pb-8 pt-3 outline-none sm:rounded-3xl"
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#ddd8d1]" />
        {children}
      </div>
    </div>
  );
}

function MessageSheet({
  agentName, firstName, avatarUrl, listings, about, setAbout, onClose,
}: Props & { about: string; setAbout: (id: string) => void; onClose: () => void }) {
  const picked = listings.find((l) => l.id === about);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [body, setBody] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const draft = picked
    ? `Hi ${firstName}, is the ${picked.price_label} plot in ${picked.place_label} still available?`
    : `Hi ${firstName}, I'd like to know more about your listings.`;
  const ready = name.trim().length > 1 && phone.replace(/\D/g, "").length >= 10;

  if (sent) {
    return (
      <Sheet title="Message sent" onClose={onClose}>
        <h2 className="font-display text-[30px] font-extrabold leading-tight text-primary">Sent to {firstName}</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-[#4a4a4a]">
          {firstName} gets your message and number right away and replies on {phone || "your phone"}.
        </p>
        <p className="mt-4 rounded-2xl bg-[#f3f0ec] px-4 py-3 text-sm text-[#4a4a4a]">
          Preview: nothing was sent. The message endpoint goes live with the agent page backend.
        </p>
        <button type="button" onClick={onClose} className="mt-6 h-14 w-full rounded-full bg-[#222] font-extrabold text-white">
          Done
        </button>
      </Sheet>
    );
  }

  return (
    <Sheet title={`Message ${agentName}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) setSent(true);
        }}
        className="flex flex-col gap-3"
      >
        <div className="flex items-center gap-3">
          {avatarUrl ? (
            <Image src={avatarUrl} alt="" width={48} height={48} className="h-12 w-12 rounded-full object-cover" />
          ) : null}
          <h2 className="font-display text-[28px] font-extrabold leading-none text-primary">Message {firstName}</h2>
        </div>
        <Field label="About">
          <select value={about} onChange={(e) => setAbout(e.target.value)} className={input}>
            <option value="">A general question</option>
            {listings.map((l) => (
              <option key={l.id} value={l.id}>
                {l.price_label} · {l.place_label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Your name">
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className={input} />
        </Field>
        <Field label="Your phone or WhatsApp number">
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="0803 000 0000 or +44…"
            className={input}
          />
        </Field>
        <Field label="Message">
          <textarea
            value={body ?? draft}
            onChange={(e) => setBody(e.target.value)}
            rows={3}
            className={`${input} h-auto py-3 leading-relaxed`}
          />
        </Field>
        <button
          type="submit"
          disabled={!ready}
          className="mt-2 h-14 rounded-full bg-[#222] text-base font-extrabold text-white disabled:bg-[#bdb8b1]"
        >
          Send to {firstName}
        </button>
        <p className="flex gap-2 text-[13px] leading-snug text-secondary">
          <ShieldIcon /> Terrain keeps a copy of this message. Never pay anyone to “hold” a plot before you’ve seen its papers.
        </p>
      </form>
    </Sheet>
  );
}

function ShareSheet({ link, onClose }: { link: Props["link"]; onClose: () => void }) {
  const [svg, setSvg] = useState("");
  const [copied, setCopied] = useState(false);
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
      <p className="mt-1 text-center text-sm text-secondary">Print it on flyers and site boards.</p>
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
    </Sheet>
  );
}

const input =
  "h-12 w-full rounded-xl border border-[#cfc9c1] bg-white px-4 text-base text-primary outline-none focus:border-[#222] focus:ring-2 focus:ring-[#222]/15";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-[13px] font-bold text-[#3a3a3a]">
      {label}
      {children}
    </label>
  );
}

function ChatIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 5h16v11H8l-4 4z" />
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
