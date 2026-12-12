"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { getCurrentUser, updateCurrentUser } from "@/lib/account";
import { uploadFile } from "@/lib/agentListing";
import { setIntro } from "@/lib/handle";

// The rest of setting up an agent's page, after they pick their link:
// their photo and a few words (what buyers see first), then an optional
// intro video that plays from the ring around their photo.

const PRIMARY =
  "flex h-14 w-full items-center justify-center rounded-full bg-[#222] font-interactive text-base font-semibold text-white disabled:opacity-40";
const QUIET = "flex h-12 w-full items-center justify-center font-interactive text-base font-semibold text-secondary underline underline-offset-4";
// Mirrors the video cap in terra-backend internal/upload/presign.go.
const MAX_VIDEO_BYTES = 200 * 1024 * 1024;

const failed = (e: unknown) =>
  e instanceof ApiError ? e.message : "We couldn’t save it. Check your connection and try again.";

/** Photo and bio. Both are needed: they're the top of the agent's page. */
export function ProfileStep({ minChars, onDone }: { minChars: number; onDone: () => void }) {
  const [photo, setPhoto] = useState("");
  const [bio, setBio] = useState("");
  const [name, setName] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getCurrentUser()
      .then((u) => {
        setPhoto(u.avatar_url ?? "");
        setBio(u.bio ?? "");
        setName(u.full_name);
      })
      .catch(() => {});
  }, []);

  const pick = async (file?: File) => {
    if (!file) return;
    setError("");
    setProgress(0);
    try {
      setPhoto(await uploadFile(file, "avatar", setProgress));
    } catch (e) {
      setError(failed(e));
    } finally {
      setProgress(null);
    }
  };

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      await updateCurrentUser({ avatar_url: photo, bio: bio.trim() });
      onDone();
    } catch (e) {
      setError(failed(e));
    } finally {
      setSaving(false);
    }
  };

  const short = bio.trim().length < minChars;
  return (
    <div>
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="mx-auto flex size-32 items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-border-rule bg-white bg-cover bg-center text-sm font-bold text-secondary"
        style={photo ? { backgroundImage: `url(${JSON.stringify(photo)})`, borderStyle: "solid" } : undefined}
        aria-label={photo ? "Change your photo" : "Add your photo"}
      >
        {progress !== null ? `${Math.round(progress * 100)}%` : photo ? null : "Add photo"}
      </button>
      <input ref={input} type="file" accept="image/jpeg,image/png" hidden onChange={(e) => pick(e.target.files?.[0])} />
      <p className="mt-3 text-center text-sm text-secondary">A clear photo of your face. Buyers want to see who they’re talking to.</p>

      <label className="mt-8 block">
        <span className="font-display text-[22px] font-extrabold text-primary">About you</span>
        <textarea
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          rows={5}
          placeholder={`${name ? name.split(" ")[0] + ", w" : "W"}here do you sell, and how do you work with buyers?`}
          className="mt-2 w-full rounded-2xl border border-border-rule bg-white px-4 py-3 text-[17px] text-primary outline-none transition-colors focus:border-[#4A7C59]"
        />
      </label>

      {error ? <p className="mt-2 text-sm text-[#B42318]">{error}</p> : null}
      <p className="mt-6 text-center text-sm text-secondary">
        {!photo ? "Add your photo to go on." : short ? `Write a little more about you (at least ${minChars} characters).` : ""}
      </p>
      <button type="button" onClick={save} disabled={saving || progress !== null || !photo || short} className={`mt-2 ${PRIMARY}`}>
        {saving ? "Saving…" : "Continue"}
      </button>
    </div>
  );
}

/** The optional intro: pick, upload, save; or remove or skip. */
export function IntroPicker({
  current,
  onDone,
  skipLabel,
}: {
  current: string;
  onDone: (url: string) => void;
  /** Shown during setup; on the account page there's nothing to skip. */
  skipLabel?: string;
}) {
  const [url, setUrl] = useState(current);
  const [progress, setProgress] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const pick = async (file?: File) => {
    if (!file) return;
    if (file.size > MAX_VIDEO_BYTES) {
      setError("That video is too big. Keep it under 200 MB.");
      return;
    }
    setError("");
    setProgress(0);
    try {
      setUrl(await uploadFile(file, "intro_video", setProgress));
    } catch (e) {
      setError(failed(e));
    } finally {
      setProgress(null);
    }
  };

  const save = async (next: string) => {
    setSaving(true);
    setError("");
    try {
      await setIntro(next);
      setUrl(next);
      onDone(next);
    } catch (e) {
      setError(failed(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      {url ? (
        <video src={url} controls playsInline preload="metadata" className="aspect-[9/16] max-h-[40dvh] w-full rounded-3xl bg-black object-contain" />
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="flex aspect-[9/16] max-h-[40dvh] w-full flex-col items-center justify-center rounded-3xl border-2 border-dashed border-border-rule bg-white text-secondary"
        >
          <span className="text-3xl">+</span>
          <span className="mt-1 font-bold text-primary">{progress !== null ? `Uploading ${Math.round(progress * 100)}%` : "Add a video"}</span>
          <span className="mt-1 px-8 text-center text-sm">About 15 seconds: who you are, where you sell, why buyers can trust you.</span>
        </button>
      )}
      <input ref={input} type="file" accept="video/mp4,video/quicktime" hidden onChange={(e) => pick(e.target.files?.[0])} />
      {error ? <p className="mt-2 text-sm text-[#B42318]">{error}</p> : null}

      {url && url !== current ? (
        <button type="button" onClick={() => save(url)} disabled={saving} className={`mt-6 ${PRIMARY}`}>
          {saving ? "Saving…" : "Use this video"}
        </button>
      ) : null}
      {url ? (
        <button type="button" onClick={() => input.current?.click()} disabled={saving || progress !== null} className={`mt-2 ${QUIET}`}>
          {progress !== null ? `Uploading ${Math.round(progress * 100)}%` : "Choose another"}
        </button>
      ) : null}
      {url && url === current ? (
        <button type="button" onClick={() => save("")} disabled={saving} className={QUIET}>
          Remove video
        </button>
      ) : null}
      {skipLabel ? (
        <button type="button" onClick={() => onDone(current)} disabled={saving} className={`mt-2 ${QUIET}`}>
          {skipLabel}
        </button>
      ) : null}
    </div>
  );
}
