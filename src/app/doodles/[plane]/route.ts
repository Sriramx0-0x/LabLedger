import { notFound } from "next/navigation";
import { PLANES, planeSvg } from "@/lib/doodles";

/** Serves the generated wallpaper tiles as static, long-cached SVGs. */
export const dynamic = "force-static";

export function generateStaticParams() {
  return PLANES.map((p) => ({ plane: `${p.name}.svg` }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ plane: string }> }) {
  const { plane } = await params;
  const p = PLANES.find((x) => `${x.name}.svg` === plane);
  if (!p) notFound();
  return new Response(planeSvg(p), {
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
