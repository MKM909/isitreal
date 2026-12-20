import { ImageResponse } from "next/og";

export interface StatusCard { kind: "alert" | "tip"; headline: string; points: string[]; footer: string }

const THEMES = {
  alert: { background: "#B3261E", accent: "#FFD54F", label: "SCAM ALERT" },
  tip: { background: "#0B5D4B", accent: "#8EF0C9", label: "SAFETY TIP" },
} as const;

/** A full-screen WhatsApp Status image (1080x1920). Text is drawn with the bundled font. */
export async function renderStatusCard(card: StatusCard): Promise<Uint8Array> {
  const theme = THEMES[card.kind];
  const headlineSize = card.headline.length > 48 ? 84 : card.headline.length > 28 ? 100 : 120;
  const image = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", backgroundColor: theme.background, padding: "150px 90px 120px", color: "white" }}>
        <div style={{ display: "flex", alignSelf: "flex-start", backgroundColor: theme.accent, color: "#111", fontSize: 44, fontWeight: 700, letterSpacing: 4, padding: "14px 30px", borderRadius: 999 }}>
          {theme.label}
        </div>
        <div style={{ display: "flex", fontSize: headlineSize, fontWeight: 700, lineHeight: 1.08, marginTop: 70 }}>{card.headline}</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 80, gap: 44 }}>
          {card.points.slice(0, 3).map((point) => (
            <div key={point} style={{ display: "flex", alignItems: "flex-start", fontSize: 58, lineHeight: 1.25 }}>
              <div style={{ display: "flex", width: 26, height: 26, borderRadius: 13, backgroundColor: theme.accent, marginTop: 24, marginRight: 34, flexShrink: 0 }} />
              <div style={{ display: "flex", flex: 1 }}>{point}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", flex: 1 }} />
        <div style={{ display: "flex", flexDirection: "column", borderTop: `4px solid ${theme.accent}`, paddingTop: 44 }}>
          <div style={{ display: "flex", fontSize: 54, fontWeight: 700 }}>Is It Real?</div>
          <div style={{ display: "flex", fontSize: 42, marginTop: 14, opacity: 0.9 }}>{card.footer}</div>
        </div>
      </div>
    ),
    { width: 1080, height: 1920 },
  );
  return new Uint8Array(await image.arrayBuffer());
}
