import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ApiError } from "@/lib/api";
import { agentLink, firstName, getAgentPage, photo } from "@/lib/agent";
import { AgentListings, ShieldIcon } from "@/components/agent/AgentListings";

// An agent's public page: what an Instagram bio link opens. Mobile first,
// one column; the Message button stays pinned at the bottom.

const load = cache(async (id: string) => {
  try {
    return await getAgentPage(id);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const p = await load((await params).id);
  const live = p.stats.find((s) => s.label.includes("listing"));
  const description = [p.verified_label, live ? `${live.value} ${live.label}` : ""].filter(Boolean).join(" · ");
  return {
    title: `${p.name} · Terrain`,
    description,
    openGraph: { title: `${p.name} on Terrain`, description, type: "profile" },
    twitter: { card: "summary_large_image", title: `${p.name} on Terrain`, description },
  };
}

export default async function AgentPageRoute({ params }: { params: Promise<{ id: string }> }) {
  const p = await load((await params).id);
  const first = firstName(p.name);
  const cover = p.listings.map(photo).find(Boolean);
  const stats = [...p.stats, ...(p.reply_label ? [{ value: p.reply_label, label: "usual reply" }] : [])].slice(0, 3);

  return (
    <main className="min-h-screen bg-canvas pb-32">
      <div className="mx-auto max-w-[480px]">
        <header className="relative h-[230px] overflow-hidden bg-[#c9bfae] sm:mt-6 sm:rounded-t-[32px]">
          {cover ? <Image src={cover} alt="" fill priority sizes="480px" className="object-cover" /> : null}
          <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-transparent" />
          <Link
            href="/"
            className="absolute left-4 top-4 flex h-9 items-center gap-2 rounded-full bg-white/95 px-3.5 font-display text-lg font-extrabold text-primary"
          >
            <span className="h-3 w-3 rounded-full bg-primary" aria-hidden="true" /> Terrain
          </Link>
        </header>

        <section className="relative -mt-16 flex flex-col items-center px-5 text-center">
          <div className="relative">
            {p.avatar_url ? (
              <Image
                src={p.avatar_url}
                alt={p.name}
                width={128}
                height={128}
                priority
                className="h-32 w-32 rounded-full border-[5px] border-canvas object-cover"
              />
            ) : (
              <div className="h-32 w-32 rounded-full border-[5px] border-canvas bg-[#e9e4dc]" />
            )}
            {p.verified ? (
              <span className="absolute bottom-1.5 right-1.5 flex h-8 w-8 items-center justify-center rounded-full border-[3px] border-canvas bg-verified">
                <Tick className="text-white" />
              </span>
            ) : null}
          </div>
          <h1 className="mt-3 font-display text-[36px] font-extrabold leading-none text-primary text-balance">{p.name}</h1>
          <p className="mt-2 text-[15px] text-secondary">
            {p.company ? `${p.role_label} · ${p.company.name}` : "Independent agent"}
          </p>
        </section>

        <section className="mx-5 mt-6 rounded-3xl border border-border-rule bg-white px-5 py-2" aria-label="What Terrain checked">
          <Check done={p.verified} title={p.verified_label} />
          {p.company ? (
            <Check
              done={p.company.verified}
              title={p.company.verified ? "Company checked against the CAC register" : "Company not checked yet"}
              detail={p.company.name}
            />
          ) : null}
        </section>

        <dl
          style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}
          className="mx-5 mt-4 grid divide-x divide-border-rule rounded-3xl border border-border-rule bg-white py-4 text-center">
          {stats.map((s) => (
            <div key={s.label} className="px-2">
              <dt className="sr-only">{s.label}</dt>
              <dd className="font-display text-[30px] font-extrabold leading-none text-primary">{s.value}</dd>
              <dd className="mt-1 text-[13px] text-secondary">{s.label}</dd>
            </div>
          ))}
        </dl>

        <AgentListings
          agentName={p.name}
          firstName={first}
          avatarUrl={p.avatar_url || undefined}
          listings={p.listings}
          seeAllLabel={p.see_all_label}
          link={agentLink(p)}
        />

        <section className="mx-5 mt-8 flex gap-3 rounded-3xl bg-[#f3f0ec] px-5 py-4 text-[14px] leading-relaxed text-[#3a3a3a]">
          <ShieldIcon />
          <p>
            <b>Never pay an “inspection fee” to hold a plot.</b> See the papers first. Something wrong with this page?{" "}
            <Link href="/contact" className="font-bold text-primary underline underline-offset-4">
              Report it
            </Link>
            .
          </p>
        </section>

        <section className="mx-5 mt-4 rounded-3xl border border-border-rule bg-white px-5 py-5">
          <h2 className="font-display text-[24px] font-extrabold leading-tight text-primary">Are you an agent?</h2>
          <p className="mt-1 text-[15px] leading-relaxed text-[#4a4a4a]">
            Get a page like {first}’s for your bio: your listings, your checks, buyers messaging you.
          </p>
          <Link
            href="/"
            className="mt-4 inline-flex min-h-11 items-center rounded-full border border-[#222] px-5 text-sm font-extrabold text-primary"
          >
            Get your own page
          </Link>
        </section>
      </div>
    </main>
  );
}

function Check({ done, title, detail }: { done: boolean; title: string; detail?: string }) {
  return (
    <div className="flex items-start gap-3 border-b border-border-rule py-3 text-left last:border-0">
      <span
        className={`mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full ${done ? "bg-verified" : "border-2 border-dashed border-[#cfc9c1]"}`}
      >
        {done ? <Tick className="text-white" size={13} /> : null}
      </span>
      <div className="min-w-0">
        <p className="text-[15px] font-bold text-primary">{title}</p>
        {detail ? <p className="text-[13px] text-secondary">{detail}</p> : null}
      </div>
    </div>
  );
}

function Tick({ className, size = 15 }: { className?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}
