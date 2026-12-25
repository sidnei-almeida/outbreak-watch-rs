import { useEffect, useState } from "react";
import type { Course, Disease, Level } from "./types";

const kept = new Map<string, Course>();

/** One place's own weeks, asked for once. Without a place, nothing is asked. `last` is the place before, for a chart that waits for the new one. */
export function useWeekly(disease: Disease, level: Level, id: number | null): { course?: Course; last?: Course; failed: boolean } {
  const path = id === null ? null : `${disease}/${level}/${id}`, [answer, setAnswer] = useState<{ path: string; course?: Course }>({ path: "" });
  useEffect(() => {
    if (!path || kept.has(path)) return;
    const stop = new AbortController();
    fetch(`/api/disease/${path}`, { signal: stop.signal })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((course: Course) => { kept.set(path, course); setAnswer({ path, course }); })
      .catch((error) => { if (error.name !== "AbortError") setAnswer((old) => ({ ...old, path })); });
    return () => stop.abort();
  }, [path]);
  const course = path ? kept.get(path) : undefined;
  return { course, last: answer.course, failed: !!path && !course && answer.path === path };
}
