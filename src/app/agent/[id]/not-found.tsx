import Link from "next/link";
import { Scene } from "@/components/Scene";

// A mistyped or expired agent link (an old handle stops redirecting after
// 90 days; see terra-backend internal/handle).
export default function AgentNotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-6">
      <div className="max-w-md text-center">
        <Scene name="agent_not_found" className="mx-auto block" />
        <h1 className="mt-6 font-display text-4xl font-bold tracking-tight text-primary">
          There’s no agent page with that name
        </h1>
        <p className="mt-3 leading-relaxed text-secondary">
          Check the link for a typo, or ask the agent to send it again.
        </p>
        <Link
          href="/browse"
          className="mt-8 inline-flex min-h-12 items-center rounded-full bg-[#222] px-6 font-interactive text-[15px] font-semibold text-white"
        >
          Browse properties
        </Link>
      </div>
    </main>
  );
}
