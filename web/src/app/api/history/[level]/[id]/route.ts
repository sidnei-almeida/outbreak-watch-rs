import { isPlace } from "@/lib/places";
import { readHistory } from "@/lib/server";

export const dynamic = "force-static";
export const revalidate = 3600;
export const generateStaticParams = () => [];

export async function GET(_: Request, { params }: { params: Promise<{ level: string; id: string }> }) {
  const { level, id } = await params;
  if (!isPlace(level, id)) return Response.json({ error: "unknown place" }, { status: 404 });
  return Response.json(await readHistory(level as "municipality" | "region", Number(id)));
}
