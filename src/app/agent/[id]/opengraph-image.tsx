import { ImageResponse } from "next/og";
import { getAgentPage, photo } from "@/lib/agent";

// The card WhatsApp, Instagram DMs and X show when the link is pasted:
// the agent's face, "ID verified on Terrain", and their best listing.

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "An agent's page on Terrain";

// Satori's built-in font has no ₦ and no bold, so the card loads the
// brand's own: Zain for the name and price, Nunito for the rest.
async function font(family: string, weight: number): Promise<ArrayBuffer | null> {
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family}:wght@${weight}`)).text();
    const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
    return url ? await (await fetch(url)).arrayBuffer() : null;
  } catch {
    return null;
  }
}

export default async function OgImage({ params }: { params: Promise<{ id: string }> }) {
  const [p, zain, nunito, nunitoBold] = await Promise.all([
    getAgentPage((await params).id),
    font("Zain", 800),
    font("Nunito", 400),
    font("Nunito", 700),
  ]);
  const fonts = [
    zain && { name: "Zain", data: zain, weight: 800 as const, style: "normal" as const },
    nunito && { name: "Nunito", data: nunito, weight: 400 as const, style: "normal" as const },
    nunitoBold && { name: "Nunito", data: nunitoBold, weight: 700 as const, style: "normal" as const },
  ].filter((f) => !!f);
  // Satori draws JPEG and PNG, not WebP.
  const top = p.listings.find((l) => /\.(jpe?g|png)(\?|$)/i.test(photo(l) ?? ""));
  const cover = top ? photo(top) : undefined;
  const live = p.stats.find((s) => s.label.includes("listing"));

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#FDFCFB", fontFamily: "Nunito" }}>
        <div style={{ width: 640, display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 64px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 34, fontWeight: 800, fontFamily: "Zain", color: "#090503" }}>
            <div style={{ width: 18, height: 18, borderRadius: 9, background: "#090503" }} />
            Terrain
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 28, marginTop: 44 }}>
            {p.avatar_url ? (
               
              <img src={p.avatar_url} width={150} height={150} style={{ borderRadius: 75, objectFit: "cover" }} alt="" />
            ) : null}
            <div style={{ display: "flex", flexDirection: "column", maxWidth: 330 }}>
              <div style={{ fontSize: 60, fontWeight: 800, fontFamily: "Zain", color: "#090503", lineHeight: 0.95 }}>{p.name}</div>
              {p.company ? <div style={{ fontSize: 26, color: "#6b6b6b", marginTop: 8 }}>{p.company.name}</div> : null}
            </div>
          </div>
          {p.verified ? (
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 40, fontSize: 30, fontWeight: 700, color: "#1A5C38" }}>
              <div style={{ width: 40, height: 40, borderRadius: 20, background: "#1A5C38", color: "white", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24 }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>
              </div>
              ID verified on Terrain
            </div>
          ) : null}
          {live ? (
            <div style={{ fontSize: 26, color: "#4a4a4a", marginTop: 16 }}>{`${live.value} ${live.label}`}</div>
          ) : null}
        </div>
        <div style={{ flex: 1, display: "flex", position: "relative", background: "#c9bfae" }}>
          {cover ? (
             
            <img src={cover} width={560} height={630} style={{ objectFit: "cover" }} alt="" />
          ) : null}
          {top ? (
            <div style={{ position: "absolute", left: 32, bottom: 32, display: "flex", flexDirection: "column", background: "white", borderRadius: 28, padding: "18px 26px" }}>
              <div style={{ fontSize: 56, fontWeight: 800, fontFamily: "Zain", color: "#090503", lineHeight: 1 }}>{top.price_label}</div>
              <div style={{ fontSize: 24, color: "#4a4a4a" }}>{top.place_label}</div>
            </div>
          ) : null}
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
