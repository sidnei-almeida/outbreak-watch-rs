"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { onScale } from "@/lib/scales";
import type { Grade, Place } from "@/lib/situation";
import { Mark } from "./Alerts";
import { Gauge, Move } from "./brand";
import { useSay } from "./Say";
import { Scroll } from "./Scroll";
import { finder, match, Search, steps } from "./Table";
import { Panel, Segmented } from "./ui";

/** Growth, for sorting: from nothing to something is the largest there is. */
export const growth = (now: number, before: number) => (before ? now / before : now ? Infinity : 0);

type Order = "chance" | "cases" | "moved" | "name";
const VALUE: Record<Exclude<Order, "name">, (p: Place) => number> = { chance: (p) => p.chance ?? -1, cases: (p) => p.tally[0], moved: (p) => growth(p.tally[0], p.tally[1]) };

type TileProps = { place: Place; grade?: Grade; /** The city inside it that the search found. */ inside?: string; on: boolean; /** The chance is the one of its region. */ lent?: boolean; onSelect: (id: number) => void };
/** One place in a block: who it is, how likely, how many cases and where they are going. Choosing one draws two blocks again, not all 497. */
export const Tile = memo(function Tile({ place: p, grade, inside, on, lent, onSelect }: TileProps) {
  const [now, before] = p.tally, { t, cases, percent } = useSay();
  return (
    <button type="button" className="tile" aria-pressed={on} onClick={() => onSelect(p.id)}>
      <b>{grade && <Mark grade={grade} size={11} />}<span>{p.name}</span></b>
      <strong>{lent && <i>{t("região", "region")} </i>}{p.chance === null ? "–" : percent(p.chance)}</strong>
      <small>{inside ? `${t("inclui", "includes")} ${inside}` : p.short}</small>
      <em>{now || before ? <>{cases(now)}<Move now={now} before={before} /></> : t("sem casos", "no cases")}</em>
      <Gauge part={onScale(p.chance ?? 0)} steps={40} heat />
    </button>
  );
});

/** Every place in blocks, two to a line where they fit. Searchable, in four orders, and in step with what is chosen on the map. */
export const Ranking = memo(function Ranking({ title, note, places, grades, lent, selected, onSelect }: {
  title: string; note: string; places: Place[]; /** The alert of each place, by its id. */ grades: Map<number, Grade>; lent: boolean; selected: number | null; onSelect: (id: number) => void;
}) {
  const { t } = useSay(), [query, setQuery] = useState(""), [order, setOrder] = useState<Order>(lent ? "cases" : "chance"), list = useRef<HTMLDivElement>(null);
  const shown = useMemo(() => {
    const named = finder(query), byName = (a: Place, b: Place) => a.name.localeCompare(b.name, "pt-BR"), value = order === "name" ? null : VALUE[order];
    return places.filter((p) => match(p, query)).sort((a, b) => {
      if (named(a) !== named(b)) return named(b) - named(a);
      const x = value?.(a) ?? 0, y = value?.(b) ?? 0;
      return x !== y ? y - x : (value && (VALUE.chance(b) - VALUE.chance(a) || VALUE.cases(b) - VALUE.cases(a))) || byName(a, b);
    });
  }, [places, query, order]);
  // A click on the map brings its block into view.
  useEffect(() => {
    const box = list.current, tile = box?.querySelector<HTMLElement>(`[data-row="${selected}"]`);
    if (!tile || !box || (tile.offsetTop >= box.scrollTop && tile.offsetTop + tile.offsetHeight <= box.scrollTop + box.clientHeight)) return;
    const top = Math.max(0, tile.offsetTop - box.clientHeight / 2);
    // Gliding past hundreds of places takes over a second, so only a short way glides.
    box.scrollTo({ top, behavior: Math.abs(top - box.scrollTop) < box.clientHeight * 2 ? "smooth" : "instant" });
  }, [selected]);
  return (
    <Panel title={title} className="ranking" note={note}>
      <Search value={query} onChange={setQuery} found={shown.length} of={places.length} onEnter={() => { if (query && shown[0]) onSelect(shown[0].id); }} />
      <Segmented label={t("Ordem", "Order")} value={order} options={[["chance", lent ? t("Chance da região", "Regional chance") : "Chance"], ["cases", t("Casos", "Cases")], ["moved", t("Variação", "Change")], ["name", t("A a Z", "A to Z")]]} onChange={(o) => { setOrder(o); list.current?.scrollTo({ top: 0 }); }} />
      <Scroll view={list}>
        <ul className="tiles" onKeyDown={steps}>{shown.map((p) => <li key={p.id} data-row={p.id}><Tile place={p} grade={grades.get(p.id)} inside={match(p, query)?.inside} on={p.id === selected} lent={lent} onSelect={onSelect} /></li>)}</ul>
        {!shown.length && <p className="empty">{t("Nenhum local com esse nome.", "No place by that name.")}</p>}
      </Scroll>
    </Panel>
  );
});
