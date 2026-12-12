import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ApiError } from "@/lib/api";
import { agentLink, firstName, firstVideo, getAgentPage } from "@/lib/agent";
import { AgentProfile, ShieldIcon } from "@/components/agent/AgentProfile";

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
  const p = await load((await params).id);
  const first = firstName(p.name);
  const all = p.map_listings?.length ? p.map_listings : p.listings;

  // Preview stand-ins until /v1/agents/{handle} sends the agent's own
  // bio, intro video and title. TODO(backend): bio, intro_video_url,
  // title_label ("Agent · Legit Empire") on the agent endpoint.
  const sampleBio = `I sell land in Abuja and Lagos. I walk every plot with you, or on a video call if you're abroad, and I show you the papers before you pay anything.`;
  const sampleVideo = firstVideo(p.listings);
  const intro = p.intro_video_url
    ? { url: p.intro_video_url, isSample: false }
    : sampleVideo
      ? { url: sampleVideo, isSample: true }
      : undefined;

  return (
    <main className="min-h-screen bg-canvas pb-32">
      <div className="mx-auto max-w-[480px]">
        <AgentProfile
          agentName={p.name}
          firstName={first}
          avatarUrl={p.avatar_url || undefined}
          titleLabel={p.company ? `Agent · ${p.company.name}` : "Independent agent"}
          verified={p.verified}
          verifiedLabel={p.verified_label}
          company={p.company}
          replyLabel={p.reply_label}
          bio={p.bio ?? sampleBio}
          bioIsSample={!p.bio}
          stats={p.stats}
          introVideo={intro}
          listings={all}
          link={agentLink(p)}
        />

        <section className="mx-5 mt-8 flex gap-3 rounded-3xl bg-[#f3f0ec] px-5 py-4 text-[14px] leading-relaxed text-[#3a3a3a]">
          <ShieldIcon />
          <p>
            <b>Never pay an “inspection fee” to hold a plot.</b> See the papers first. Something wrong with this page?{" "}
            <Link href="/contact" className="-my-3 inline-flex min-h-11 items-center px-1 font-bold text-primary underline underline-offset-4">
              Report it
            </Link>
            .
          </p>
        </section>

        <section className="mx-5 mt-4 rounded-3xl border border-border-rule bg-white px-5 py-5">
          <h2 className="font-display text-[24px] font-extrabold leading-tight text-primary">Are you an agent?</h2>
          <p className="mt-1 text-[15px] leading-relaxed text-[#4a4a4a]">
            Get a page like {first}’s for your bio: your listings on a map, your checks, buyers messaging you.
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
