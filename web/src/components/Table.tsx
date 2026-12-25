"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { count } from "@/lib/format";
import { Icon } from "./Icon";
import { Scroll } from "./Scroll";

type Named = { id: number; name: string; within: string };
export type Column<T> = { key: string; title: string; value?: (row: T) => number; cell: (row: T) => React.ReactNode; className?: string };
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

type RowProps<T> = { row: T; on: boolean; columns: Column<T>[]; onSelect?: (id: number) => void; mark?: (row: T) => React.ReactNode };
/** Choosing a place draws two rows again, not all 497. */
const Row = memo(function Row<T extends Named>({ row, on, columns, onSelect, mark }: RowProps<T>) {
  return (
    <tr data-row={row.id} aria-selected={onSelect && on} onClick={() => onSelect?.(row.id)}>
      <td className="name"><div>{mark?.(row)}{onSelect ? <button type="button" onClick={(e) => { e.stopPropagation(); onSelect(row.id); }}>{row.name}</button> : <span>{row.name}</span>}<small>{row.within.replace("Região de ", "")}</small></div></td>
      {columns.map((c) => <td key={c.key} className={c.className ?? c.key}>{c.cell(row)}</td>)}
    </tr>
  );
}) as <T extends Named>(props: RowProps<T>) => React.ReactNode;

/** Places in rows: searchable, sortable by any column with a value, and in step with what is chosen on the map. */
export function Table<T extends Named>({ rows, columns, first, selected, onSelect, mark, search }: {
  rows: T[]; columns: Column<T>[]; /** The column it starts sorted by. */ first: string; selected?: number | null; /** Without it, the rows are only read. */ onSelect?: (id: number) => void; /** Something in front of the name. */ mark?: (row: T) => React.ReactNode; search?: string;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({ key: first, down: true });
  const list = useRef<HTMLDivElement>(null);
  const shown = useMemo(() => {
    const wanted = plain(query.trim()), value = columns.find((c) => c.key === sort.key)?.value, way = sort.down ? -1 : 1;
    const byName = (a: T, b: T) => a.name.localeCompare(b.name, "pt-BR"), start = columns.find((c) => c.key === first)?.value;
    return rows.filter((r) => !wanted || plain(`${r.name} ${r.within}`).includes(wanted)).sort((a, b) => {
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
      {search && <Search label={search} value={query} onChange={setQuery} found={shown.length} of={rows.length} onEnter={() => { if (shown[0]) onSelect?.(shown[0].id); }} />}
      <Scroll view={list}>
        <table>
          <thead><tr>{head("name", "Local", true)}{columns.map((c) => head(c.key, c.title, !!c.value, c.className ?? c.key))}</tr></thead>
          <tbody onKeyDown={(e) => {
            const row = (e.target as Element).closest("tr"), next = e.key === "ArrowDown" ? row?.nextElementSibling : e.key === "ArrowUp" ? row?.previousElementSibling : null;
            if (next) { e.preventDefault(); next.querySelector("button")?.focus(); }
          }}>
            {shown.map((row) => <Row key={row.id} row={row} on={row.id === selected} columns={columns} onSelect={onSelect} mark={mark} />)}
          </tbody>
        </table>
        {!shown.length && <p className="empty">Nenhum local com esse nome.</p>}
      </Scroll>
    </>
  );
}

/** A line of lights to write on. The lit ones are the share of places that still match, and the cursor is a block, as on a terminal. Slash goes to it. */
function Search({ label, value, onChange, found, of, onEnter }: { label: string; value: string; onChange: (value: string) => void; found: number; of: number; onEnter: () => void }) {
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
            if (e.key === "ArrowDown") { e.preventDefault(); input.current?.closest(".panel, .sheet")?.querySelector<HTMLElement>("tbody button")?.focus(); }
          }} />
        <i style={{ left: `${at}ch` }} aria-hidden />
      </span>
      {value ? <button type="button" aria-label="Limpar a busca" onClick={() => { onChange(""); setAt(0); input.current?.focus(); }}><Icon name="close" size={1.5} /></button> : <kbd aria-hidden>/</kbd>}
      <output>{count(found)}</output>
      <i className="gauge" style={{ "--steps": 60, "--part": `${of ? Math.ceil((found / of) * 60) / 0.6 : 0}%` } as React.CSSProperties} aria-hidden />
    </label>
  );
}
