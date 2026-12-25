import { useEffect, useState } from "react";
import type { Course, Disease, Level } from "./types";

const kept = new Map<string, Course>();

/** One place's own weeks, asked for once. Without a place, nothing is asked. */
export function useWeekly(disease: Disease, level: Level, id: number | null): { course?: Course; failed: boolean } {
  const path = id === null ? null : `${disease}/${level}/${id}`, [answer, setAnswer] = useState("");
  useEffect(() => {
    if (!path || kept.has(path)) return;
    const stop = new AbortController();
    fetch(`/api/disease/${path}`, { signal: stop.signal })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((course: Course) => { kept.set(path, course); setAnswer(path); })
      .catch((error) => { if (error.name !== "AbortError") setAnswer(path); });
    return () => stop.abort();
  }, [path]);
  const course = path ? kept.get(path) : undefined;
  return { course, failed: !!path && !course && answer === path };
}
