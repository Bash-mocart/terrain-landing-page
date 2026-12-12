import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { ApiError } from "@/lib/api";
import { firstName, getAgentPage, isStaffId } from "@/lib/agent";
import { AgentProfile } from "@/components/agent/AgentProfile";

// An agent's public page: what an Instagram bio link opens. Mobile first:
// map of their listings, who they are, how to reach them, their bio, then
// their listings with filters. The Message button stays pinned.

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
  const id = (await params).id;
  const p = await load(id);
  const first = firstName(p.name);
  const all = p.map_listings?.length ? p.map_listings : p.listings;

  // An old handle (changed in the last 90 days) opens the agent's page
  // with their current handle: send the visitor to the current address.
  if (p.handle && p.handle !== id.toLowerCase() && !isStaffId(id)) permanentRedirect(p.link.url);
  const intro = p.intro_video_url ? { url: p.intro_video_url } : undefined;

  return (
    <main className="min-h-screen bg-canvas pb-32">
      <div className="mx-auto max-w-[480px]">
        <AgentProfile
          agentName={p.name}
          firstName={first}
          avatarUrl={p.avatar_url || undefined}
          titleLabel={p.company ? `${p.role_label} · ${p.company.name}` : p.role_label}
          verified={p.verified}
          verifiedLabel={p.verified_label}
          company={p.company}
          replyLabel={p.reply_label}
          bio={p.bio}
          stats={p.stats}
          introVideo={intro}
          listings={all}
          link={p.link}
          whatsappUrl={p.whatsapp_url}
        />

        <p className="mx-5 mt-8 text-center text-sm text-secondary">
          Something wrong with this page?{" "}
          <Link href="/contact" className="-my-3 inline-flex min-h-11 items-center px-1 font-bold text-primary underline underline-offset-4">
            Report it
          </Link>
        </p>

        <section className="mx-5 mt-4 rounded-3xl border border-border-rule bg-white px-5 py-5">
          <h2 className="font-display text-[24px] font-extrabold leading-tight text-primary">Are you an agent?</h2>
          <p className="mt-1 text-[15px] leading-relaxed text-[#4a4a4a]">
            Get a page like {first}’s for your bio: your listings on a map, your checks, buyers messaging you.
          </p>
          <Link
            href="/agent/new"
            className="mt-4 inline-flex min-h-11 items-center rounded-full border border-[#222] px-5 text-sm font-extrabold text-primary"
          >
            Get your own page
          </Link>
        </section>
      </div>
    </main>
  );
}
