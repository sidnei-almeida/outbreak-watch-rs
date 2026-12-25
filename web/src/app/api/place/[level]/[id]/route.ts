import { isPlace } from "@/lib/places";
import { readPlace } from "@/lib/server";

export const dynamic = "force-static";
export const revalidate = 3600;
export const generateStaticParams = () => [];

/** Every disease in one place at once, for the screens that compare them. */
export async function GET(_: Request, { params }: { params: Promise<{ level: string; id: string }> }) {
  const { level, id } = await params;
  if (!isPlace(level, id)) return Response.json({ error: "unknown place" }, { status: 404 });
  return Response.json(await readPlace(level as "municipality" | "region", Number(id)));
}
