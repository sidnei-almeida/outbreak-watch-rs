"use client";

import { useState } from "react";
import type { Place } from "@/lib/situation";
import { Icon, type IconName } from "./Icon";
import { Tile } from "./Ranking";
import { match, Search } from "./Table";
import { Segmented } from "./ui";

const PLACES = ["Bagé", "Caxias do Sul", "Erechim", "Ijuí", "Lajeado", "Passo Fundo", "Pelotas", "Santa Maria", "Santa Rosa", "Torres", "Uruguaiana", "Vacaria"].map((name, id) => ({ id, name, within: "" }));
const ICONS: IconName[] = ["search", "close", "plus", "minus", "whole", "left", "right", "down", "now", "bars", "back", "pulse", "text", "ring", "play", "pause"];

const EXAMPLES = [["Caibaté", "Santo Ângelo", 0.1, 2, 0], ["São Borja", "Santo Ângelo", 0.29, 14, 12], ["Pelotas", "Pelotas", 0.62, 18, 20]].map(([name, within, chance, now, before], id) => ({ id, name, within, chance, tally: [now, before, 0, 0, 0] }) as unknown as Place);

/** Three places as they look in the list. */
export function Blocks() {
  const [on, setOn] = useState<number | null>(1);
  return <ul className="tiles">{EXAMPLES.map((p) => <li key={p.id}><Tile place={p} grade={p.id === 2 ? "critical" : undefined} on={on === p.id} onSelect={(id) => setOn(on === id ? null : id)} /></li>)}</ul>;
}

/** The controls of the dashboard, working, for the page about the brand. */
export function Controls() {
  const [query, setQuery] = useState(""), [level, setLevel] = useState<"a" | "b">("a"), [years, setYears] = useState<"1" | "3" | "all">("3");
  const found = PLACES.filter((p) => match(p, query));
  return (
    <div className="kit-controls">
      <figure className="broad"><figcaption>Busca: a linha acesa é quanto sobrou</figcaption><div><Search value={query} onChange={setQuery} found={found.length} of={PLACES.length} onEnter={() => found[0] && setQuery(found[0].name)} /><p>{found.map((p) => p.name).join(", ") || "Nenhum local com esse nome."}</p></div></figure>
      <figure><figcaption>Chaves: a escolhida fica acesa</figcaption><div><Segmented label="Nível, exemplo" value={level} options={[["a", "Municípios"], ["b", "Regiões"]]} onChange={setLevel} /><Segmented label="Período, exemplo" value={years} options={[["1", "1 ano"], ["3", "3 anos"], ["all", "Tudo"]]} onChange={setYears} /></div></figure>
      <figure><figcaption>Ícones: até 7 por 7 pixels</figcaption><div className="icons">{ICONS.map((name) => <Icon key={name} name={name} size={3} />)}</div></figure>
    </div>
  );
}
