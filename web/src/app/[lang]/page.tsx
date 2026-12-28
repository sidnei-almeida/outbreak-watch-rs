import { Dashboard } from "@/components/Dashboard";
import regions from "@/data/scores-regions.json";
import municipalities from "@/data/scores-municipalities.json";
import { readSnapshot } from "@/lib/server";
import others from "@/data/scores-others.json";
import type { AllScores } from "@/lib/situation";

// The data changes twice a week, so one reading an hour is plenty and keeps the database asleep.
export const dynamic = "force-static";
export const revalidate = 3600;
/** There are two languages, and nothing else to keep ready here. */
export const dynamicParams = false;

export default async function Page() {
  return <Dashboard data={await readSnapshot()} scores={{ dengue: { region: regions, municipality: municipalities }, others } as unknown as AllScores} />;
}
