"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import type { AgentListing } from "@/lib/agent";
import { photo, sizeLabel } from "@/lib/agent";

type Props = {
  agentName: string;
  firstName: string;
  avatarUrl?: string;
  listings: AgentListing[];
  seeAllLabel?: string;
  link: { label: string; url: string };
};

/** The listings grid, the pinned Message button and the two sheets
 *  (message, share). One client island so "Ask about this plot" can open
 *  the message sheet with that plot picked. */
export function AgentListings(props: Props) {
  const { firstName, listings, seeAllLabel } = props;
  const [sheet, setSheet] = useState<"message" | "share" | null>(null);
  const [about, setAbout] = useState<string>("");

  const ask = (id: string) => {
    setAbout(id);
    setSheet("message");
  };

  return (
    <>
      <section className="px-5 pt-8">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-[26px] font-extrabold leading-none text-primary">
            Listings
          </h2>
          <button
            type="button"
            onClick={() => setSheet("share")}
            className="flex min-h-11 items-center gap-2 rounded-full border border-border-rule bg-white px-4 text-sm font-bold text-primary"
          >
            <QrIcon /> Share page
          </button>
        </div>
        <ul className="mt-4 grid grid-cols-2 gap-3">
          {listings.map((l) => (
            <li key={l.id} className="min-w-0">
              <ListingTile listing={l} onAsk={() => ask(l.id)} />
            </li>
          ))}
        </ul>
        {seeAllLabel ? (
          <p className="mt-4 text-center text-sm font-bold text-primary">{seeAllLabel}</p>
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
    </>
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
