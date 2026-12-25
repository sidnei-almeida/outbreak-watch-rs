import { useEffect, useState } from "react";
import { again } from "./rest";
import type { Course, Disease, Level, PlaceCourses } from "./types";

const kept = new Map<string, unknown>(), asked = new Map<string, Promise<unknown>>();

/** One answer for each address, however many parts of the screen want it. After a failure, it can be asked for again. */
function ask(path: string): Promise<unknown> {
  const now = asked.get(path) ?? fetch(path).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((body) => { kept.set(path, body); return body; }).finally(() => asked.delete(path));
  asked.set(path, now);
  return now;
}

/** Without a path, nothing is asked. `last` is the answer before, for a chart that waits for the new one. It has to be about the same thing, which is how the paths of both begin. */
function useAsked<T>(path: string | null, about: string): { answer?: T; last?: T; failed: boolean } {
  const [state, setState] = useState<{ path: string; answer?: T }>({ path: "" });
  useEffect(() => {
    if (!path || kept.has(path)) return;
    let here = true;
    ask(path).then((answer) => { if (here) setState({ path, answer: answer as T }); }, () => { if (here) setState({ path }); });
    return () => { here = false; };
  }, [path]);
  // A chart does not answer while it waits, so a mouse that came in meanwhile is told about it now.
  useEffect(again, [state]);
  const answer = path ? (kept.get(path) as T | undefined) : undefined;
  return { answer, last: state.path.startsWith(about) ? state.answer : undefined, failed: !!path && !answer && state.path === path };
}

/** One disease in one place, week by week. */
export const useWeekly = (disease: Disease, level: Level, id: number | null) => useAsked<Course>(id === null ? null : `/api/disease/${disease}/${level}/${id}`, `/api/disease/${disease}/`);
/** All of them in one place. */
export const usePlace = (level: Level, id: number | null) => useAsked<PlaceCourses>(id === null ? null : `/api/place/${level}/${id}`, "/api/place/");
