"use client";

import { useEffect, useState } from "react";
import { getMyHandle, type HandleAnswer } from "@/lib/handle";
import { HandlePicker } from "@/components/agent/HandlePicker";
import { IntroPicker } from "@/components/agent/Setup";

/** An agent's page address on their account: see it, open it, change it.
 *  Hidden for anyone who can't have a page (buyers). */
export function YourPage() {
  const [mine, setMine] = useState<HandleAnswer | null>(null);

  useEffect(() => {
    getMyHandle().then(setMine).catch(() => {});
  }, []);

  if (!mine?.can_claim) return null;
  return (
    <section className="mt-6 rounded-3xl border border-border-rule bg-white p-6 sm:p-8">
      <h2 className="font-display text-2xl font-bold text-primary">Your page</h2>
      {mine.url ? (
        <a href={mine.url} className="mt-1 inline-flex min-h-11 items-center text-sm font-bold text-primary underline underline-offset-4">
          Open {mine.url_label}
        </a>
      ) : null}
      <div className="mt-4">
        <HandlePicker
          key={mine.handle}
          mine={mine}
          saveLabel={mine.handle ? "Change link" : "Use this link"}
          onSaved={(a) => setMine({ ...mine, ...a })}
        />
      </div>
      <h3 className="mt-10 font-display text-xl font-bold text-primary">Intro video</h3>
      <p className="mt-1 text-sm text-secondary">Optional. It plays when buyers tap your photo.</p>
      <div className="mt-4 max-w-xs">
        <IntroPicker current={mine.intro_video_url ?? ""} onDone={(url) => setMine({ ...mine, intro_video_url: url })} />
      </div>
    </section>
  );
}
