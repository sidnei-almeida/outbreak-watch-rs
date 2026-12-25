import { Dashboard } from "@/components/Dashboard";
import regions from "@/data/scores-regions.json";
import municipalities from "@/data/scores-municipalities.json";
import { readSnapshot } from "@/lib/server";
import type { Scores } from "@/lib/types";

// The data changes twice a week, so one reading an hour is plenty and keeps the database asleep.
export const dynamic = "force-static";
export const revalidate = 3600;

export default async function Page() {
  return <Dashboard data={await readSnapshot()} scores={{ region: regions as unknown as Scores, municipality: municipalities as unknown as Scores }} />;
}
