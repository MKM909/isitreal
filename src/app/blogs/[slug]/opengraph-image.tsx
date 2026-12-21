import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { BLOG_POSTS } from "@/lib/blog-posts";

export const alt = "Ava's field notes article share card from Is It Real?";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

type Props = { params: Promise<{ slug: string }> };

export default async function OpenGraphImage({ params }: Props) {
  const { slug } = await params;
  const post = BLOG_POSTS.find((item) => item.slug === slug);
  if (!post) notFound();
  const mascot = await readFile(join(process.cwd(), "public/icon-192.png"));
  const mascotSrc = `data:image/png;base64,${mascot.toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          alignItems: "center",
          background: "#f7f7f7",
          display: "flex",
          height: "100%",
          justifyContent: "center",
          padding: 42,
          width: "100%",
        }}
      >
        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e5e5e5",
            borderRadius: 34,
            display: "flex",
            flexDirection: "column",
            height: "100%",
            justifyContent: "space-between",
            padding: "52px 64px",
            width: "100%",
          }}
        >
          <div style={{ alignItems: "center", display: "flex", gap: 18 }}>
            <img alt="" height={58} src={mascotSrc} style={{ borderRadius: 14, height: 58, width: 58 }} width={58} />
            <div style={{ color: "#00965e", fontSize: 23, fontWeight: 700, letterSpacing: 3 }}>
              AVA'S FIELD NOTES
            </div>
          </div>
          <div
            style={{
              color: "#2f2d2d",
              display: "flex",
              fontFamily: "Georgia, serif",
              fontSize: 58,
              lineHeight: 1.12,
              maxHeight: 245,
              overflow: "hidden",
            }}
          >
            {post.title}
          </div>
          <div style={{ alignItems: "center", display: "flex", justifyContent: "space-between" }}>
            <div style={{ color: "#666666", display: "flex", fontSize: 23, maxWidth: 800 }}>
              {post.description.replaceAll("₦", "N")}
            </div>
            <div style={{ color: "#00965e", display: "flex", fontSize: 24, fontWeight: 700 }}>
              isitreal.cv
            </div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
