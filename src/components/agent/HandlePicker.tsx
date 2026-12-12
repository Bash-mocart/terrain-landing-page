"use client";

import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { checkHandle, claimHandle, type HandleAnswer } from "@/lib/handle";

// Pick or change the agent's handle, the name in their page's address.
// The address is shown as they type, so they see the link buyers will
// get; every rule and message comes from the server (internal/handle).

const SUFFIX = ".terrain.realestate";

export function HandlePicker({
  mine,
  saveLabel,
  onSaved,
}: {
  mine: HandleAnswer;
  saveLabel: string;
  onSaved: (saved: HandleAnswer) => void;
}) {
  const [name, setName] = useState(mine.handle);
  const [check, setCheck] = useState<HandleAnswer | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const unchanged = name === mine.handle;

  // Ask the server as they type, once they pause.
  useEffect(() => {
    if (!name || unchanged) return;
    let live = true;
    const t = setTimeout(() => {
      checkHandle(name)
        .then((a) => live && setCheck(a))
        .catch(() => live && setCheck(null));
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [name, unchanged]);

  const current = check?.handle === name ? check : null;

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      onSaved(await claimHandle(name));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "We couldn’t save it. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <label className="flex h-14 items-center rounded-2xl border border-border-rule bg-white px-4 text-[17px] transition-colors focus-within:border-[#4A7C59]">
        <span className="sr-only">Your page name</span>
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value.toLowerCase().replace(/[\s@]/g, ""));
            setError("");
          }}
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={30}
          placeholder="yourname"
          className="min-w-0 flex-1 bg-transparent text-primary outline-none"
        />
        <span className="shrink-0 text-secondary">{SUFFIX}</span>
      </label>

      <p className="mt-4 text-[13px] font-bold uppercase tracking-[0.12em] text-secondary">Your link</p>
      <p className="mt-1 font-display text-[26px] font-extrabold leading-tight text-primary">
        <span className="[overflow-wrap:anywhere]">{name || "yourname"}</span>
        <wbr />
        <span className="whitespace-nowrap text-secondary">{SUFFIX}</span>
      </p>

      <p className="mt-2 min-h-5 text-sm" aria-live="polite">
        {error ? (
          <span className="text-[#B42318]">{error}</span>
        ) : unchanged || !name ? (
          <span className="text-secondary">{mine.note}</span>
        ) : !current ? (
          <span className="text-secondary">Checking…</span>
        ) : current.available ? (
          <span className="font-bold text-primary">✓ It’s free</span>
        ) : (
          <span className="text-[#B42318]">{current.message}</span>
        )}
      </p>

      <button
        type="button"
        onClick={save}
        disabled={saving || unchanged || !current?.available}
        className="mt-6 flex h-14 w-full items-center justify-center rounded-full bg-[#222] font-interactive text-base font-semibold text-white disabled:opacity-40"
      >
        {saving ? "Saving…" : saveLabel}
      </button>
    </div>
  );
}
