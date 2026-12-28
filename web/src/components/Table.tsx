"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Icon";
import { useSay } from "./Say";
import { Scroll } from "./Scroll";

export type Named = { id: number; name: string; within: string; /** The same in as few words as possible. */ short: string; /** The names of the places inside it. */ inside?: string[]; /** Another name that a search may use. */ also?: string };
export type Column<T> = { key: string; title: string; value?: (row: T) => number; cell: (row: T) => React.ReactNode; className?: string };
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** What a search says about a place: nothing when it does not match, its own name when it does, or the city inside it that was meant. */
export function match(place: Omit<Named, "short">, query: string): { inside?: string } | null {
  const wanted = plain(query.trim());
  if (!wanted || plain(`${place.name} ${place.within} ${place.also ?? ""}`).includes(wanted)) return {};
  const inside = place.inside?.find((n) => plain(n) === wanted) ?? place.inside?.find((n) => plain(n).startsWith(wanted)) ?? place.inside?.find((n) => plain(n).includes(wanted));
  return inside ? { inside } : null;
}

/** How well a search names a place: exactly, by a city inside it, by its beginning, or only in passing. */
export function finder(query: string): (place: Omit<Named, "short">) => number {
  const wanted = plain(query.trim());
  return (place) => { const name = plain(place.name); return !wanted ? 0 : name === wanted ? 3 : place.inside?.some((n) => plain(n) === wanted) ? 2 : Number(name.startsWith(wanted)); };
}

/** The arrows walk through a list of blocks, whatever the number of columns. */
export function steps(e: React.KeyboardEvent<HTMLUListElement>) {
  const list = e.currentTarget, items = [...list.children], here = items.indexOf((e.target as Element).closest("li")!), across = getComputedStyle(list).gridTemplateColumns.split(" ").length;
  const by = { ArrowDown: across, ArrowUp: -across, ArrowRight: 1, ArrowLeft: -1 }[e.key], next = by && items[here + by];
  if (next) { e.preventDefault(); next.querySelector("button")?.focus(); }
}

type RowProps<T> = { row: T; /** The city inside it that the search found. */ inside?: string; on: boolean; columns: Column<T>[]; onSelect?: (id: number) => void };
/** Choosing a place draws two rows again, not all 497. */
const Row = memo(function Row<T extends Named>({ row, inside, on, columns, onSelect }: RowProps<T>) {
  const { t } = useSay();
  return (
    <tr data-row={row.id} aria-selected={onSelect && on} onClick={() => onSelect?.(row.id)}>
      <td className="name"><div>{onSelect ? <button type="button" onClick={(e) => { e.stopPropagation(); onSelect(row.id); }}>{row.name}</button> : <span>{row.name}</span>}<small>{inside ? `${t("inclui", "includes")} ${inside}` : row.short}</small></div></td>
      {columns.map((c) => <td key={c.key} className={c.className ?? c.key}>{c.cell(row)}</td>)}
    </tr>
  );
}) as <T extends Named>(props: RowProps<T>) => React.ReactNode;

/** Places in rows: searchable, sortable by any column with a value, and in step with what is chosen on the map. */
export function Table<T extends Named>({ rows, columns, first, selected, onSelect }: {
  rows: T[]; columns: Column<T>[]; /** The column it starts sorted by. */ first: string; selected?: number | null; /** Without it, the rows are only read. */ onSelect?: (id: number) => void;
}) {
  const { t } = useSay(), [query, setQuery] = useState("");
  const [sort, setSort] = useState({ key: first, down: true });
  const list = useRef<HTMLDivElement>(null);
  const shown = useMemo(() => {
    const named = finder(query), value = columns.find((c) => c.key === sort.key)?.value, way = sort.down ? -1 : 1;
    const byName = (a: T, b: T) => a.name.localeCompare(b.name, "pt-BR"), start = columns.find((c) => c.key === first)?.value;
    return rows.filter((r) => match(r, query)).sort((a, b) => {
      // The place that was named comes before the ones that only mention it.
      if (named(a) !== named(b)) return named(b) - named(a);
      if (!value) return way * byName(a, b);
      const x = value(a), y = value(b);
      return x !== y ? way * (x - y) : (start ? start(b) - start(a) : 0) || byName(a, b);
    });
  }, [rows, columns, first, query, sort]);
  // A click on the map brings its row into view.
  useEffect(() => {
    const box = list.current, row = box?.querySelector<HTMLElement>(`[data-row="${selected}"]`);
    if (!row || !box || (row.offsetTop >= box.scrollTop + 30 && row.offsetTop <= box.scrollTop + box.clientHeight - 40)) return;
    const top = Math.max(0, row.offsetTop - box.clientHeight / 2);
    // Gliding past hundreds of rows takes over a second, so only a short way glides.
    box.scrollTo({ top, behavior: Math.abs(top - box.scrollTop) < box.clientHeight * 2 ? "smooth" : "instant" });
  }, [selected]);
  const head = (key: string, title: string, sortable: boolean, className = key) => (
    <th key={key} className={className} aria-sort={sort.key === key ? (sort.down ? "descending" : "ascending") : undefined}>
      {sortable ? <button type="button" onClick={() => setSort({ key, down: sort.key === key ? !sort.down : key !== "name" })}>{title}</button> : title}
    </th>
  );
  return (
    <>
      <Search value={query} onChange={setQuery} found={shown.length} of={rows.length} onEnter={() => { if (shown[0]) onSelect?.(shown[0].id); }} />
      <Scroll view={list}>
        <table>
          <thead><tr>{head("name", t("Local", "Place"), true)}{columns.map((c) => head(c.key, c.title, !!c.value, c.className ?? c.key))}</tr></thead>
          <tbody onKeyDown={(e) => {
            const row = (e.target as Element).closest("tr"), next = e.key === "ArrowDown" ? row?.nextElementSibling : e.key === "ArrowUp" ? row?.previousElementSibling : null;
            if (next) { e.preventDefault(); next.querySelector("button")?.focus(); }
          }}>
            {shown.map((row) => <Row key={row.id} row={row} inside={match(row, query)?.inside} on={row.id === selected} columns={columns} onSelect={onSelect} />)}
          </tbody>
        </table>
        {!shown.length && <p className="empty">{t("Nenhum local com esse nome.", "No place by that name.")}</p>}
      </Scroll>
    </>
  );
}

/** A line of lights to write on. The lit ones are the share of places that still match, and the cursor is a block, as on a terminal. Slash goes to it. */
export function Search({ value, onChange, found, of, onEnter }: { value: string; onChange: (value: string) => void; found: number; of: number; onEnter: () => void }) {
  const { t, count } = useSay(), label = t("Buscar cidade ou região", "Find a town or region");
  const input = useRef<HTMLInputElement>(null), [at, setAt] = useState(0), place = () => setAt(input.current?.selectionStart ?? 0);
  useEffect(() => {
    const slash = (e: KeyboardEvent) => { if (e.key === "/" && !(e.target as Element).closest("input")) { e.preventDefault(); input.current?.focus(); } };
    document.addEventListener("keydown", slash);
    return () => document.removeEventListener("keydown", slash);
  }, []);
  return (
    <label className="search">
      <Icon name="search" />
      <span className="field">
        <input ref={input} type="text" value={value} maxLength={26} placeholder={label} aria-label={label} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search"
          onChange={(e) => { onChange(e.target.value); place(); }} onSelect={place}
          onKeyDown={(e) => {
            if (e.key === "Enter") onEnter();
            if (e.key === "Escape" && value) { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); onChange(""); setAt(0); }
            if (e.key === "ArrowDown") { e.preventDefault(); input.current?.closest(".panel, .sheet")?.querySelector<HTMLElement>("tbody button, .tiles li:not(.off) button")?.focus(); }
          }} />
        <i style={{ left: `${at}ch` }} aria-hidden />
      </span>
      {value ? <button type="button" aria-label={t("Limpar a busca", "Clear the search")} onClick={() => { onChange(""); setAt(0); input.current?.focus(); }}><Icon name="close" size={1.5} /></button> : <kbd aria-hidden>/</kbd>}
      <output>{count(found)}</output>
      <i className="gauge" style={{ "--steps": 120, "--part": `${of ? Math.ceil((found / of) * 120) / 1.2 : 0}%` } as React.CSSProperties} aria-hidden />
    </label>
  );
}
