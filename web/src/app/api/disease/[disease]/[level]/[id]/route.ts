import { readCourse } from "@/lib/server";
import { DISEASES, isPlace } from "@/lib/places";

export const dynamic = "force-static";
export const revalidate = 3600;
export const generateStaticParams = () => [];

export async function GET(_: Request, { params }: { params: Promise<{ disease: string; level: string; id: string }> }) {
  const { disease, level, id } = await params, known = DISEASES.find((d) => d === disease);
  // Mpox has too few cases to be shown by place without pointing to someone.
  if (!known || known === "mpox" || !isPlace(level, id)) return Response.json({ error: "unknown place" }, { status: 404 });
  return Response.json(await readCourse(known, level as "municipality" | "region", Number(id)));
}
