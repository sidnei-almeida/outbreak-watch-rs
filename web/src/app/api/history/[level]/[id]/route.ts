import { readHistory } from "@/lib/server";

export const dynamic = "force-static";
export const revalidate = 3600;
export const generateStaticParams = () => [];

export async function GET(_: Request, { params }: { params: Promise<{ level: string; id: string }> }) {
  const { level, id } = await params;
  // Codes of municipalities have six digits, and those of regions five.
  const valid = (level === "municipality" && /^43\d{4}$/.test(id)) || (level === "region" && /^430\d\d$/.test(id));
  if (!valid) return Response.json({ error: "unknown place" }, { status: 404 });
  return Response.json(await readHistory(level as "municipality" | "region", Number(id)));
}
