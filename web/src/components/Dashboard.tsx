"use client";

import { useCallback, useMemo, useState } from "react";
import { addDays, addWeeks, change, count, decimal, epiWeek, longDate, per100k, percent, shortDate, span, weeksBetween } from "@/lib/format";
import { band, INCIDENCE, RISK } from "@/lib/scales";
import type { Level, Place, Scores, Snapshot } from "@/lib/types";
import { LeadBars, Seasons, Spark } from "./charts";
import { Detail } from "./Detail";
import { Method } from "./Method";
import { Overview } from "./Overview";
import { Ranking } from "./Ranking";
import { Replay } from "./Replay";
import { Respiratory } from "./Respiratory";
import { StateMap } from "./StateMap";
import { Legend, Panel, Segmented, TipRows, useTip } from "./ui";

const VIEWS = [["panorama", "Panorama"], ["situacao", "Dengue"], ["retrospectiva", "Retrospectiva"], ["respiratorias", "Respiratórias"], ["metodo", "Método"]] as const;
type View = (typeof VIEWS)[number][0];
type Metric = "chance" | "rate";
const highest = (places: Place[]) => places.reduce((a, b) => (b.chance > a.chance ? b : a));

export function Dashboard({ data, scores }: { data: Snapshot; scores: Record<Level, Scores> }) {
  const [view, setView] = useState<View>("panorama");
  const week = epiWeek(data.lastWeek);
  return (
    <div className={`shell ${view}`}>
      <header className="bar">
        <div className="brand">
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden><path d="M2 14.500 6.500 9l3.500 3L18 3.500" fill="none" stroke="#a3d0ef" strokeWidth="1.750" strokeLinejoin="round" strokeLinecap="round" /><circle cx="18" cy="3.500" r="1.900" fill="#f08672" /><path d="M2 18h16" stroke="#56616b" strokeWidth="1.250" /></svg>
          <h1>Outbreak Watch <span>RS</span></h1>
        </div>
        <nav aria-label="Telas">{VIEWS.map(([key, text]) => <button key={key} type="button" aria-current={key === view ? "page" : undefined} onClick={() => setView(key)}>{text}</button>)}</nav>
        <p className="status"><span>Semana {week.week} de {week.year}</span><span>Dados até {longDate(addDays(data.lastWeek, 6))}</span></p>
      </header>
      <main>
        {view === "panorama" && <Overview data={data} />}
        {view === "situacao" && <Situation data={data} scores={scores} />}
        {view === "retrospectiva" && <Replay data={data} scores={scores.municipality} />}
        {view === "respiratorias" && <Respiratory data={data} />}
        {view === "metodo" && <Method scores={scores} data={data} />}
      </main>
      <footer className="foot"><span>Estudo independente. Não é um alerta oficial de saúde.</span><span>InfoDengue, Ministério da Saúde, IBGE e NASA</span></footer>
    </div>
  );
}

function Situation({ data, scores }: { data: Snapshot; scores: Record<Level, Scores> }) {
  const [level, setLevel] = useState<Level>("municipality");
  const [metric, setMetric] = useState<Metric>("chance");
  const [picked, setPicked] = useState<Record<Level, number | null>>({ municipality: null, region: null });
  const { show, hide, tip } = useTip();
  const places = level === "region" ? data.regions : data.municipalities;
  const { lastComplete } = data.diseases.dengue, four = span(addWeeks(lastComplete, -3), 4);
  const byId = useMemo(() => new Map(places.map((p) => [p.id, p])), [places]);
  const chosen = byId.get(picked[level] ?? 0) ?? highest(places);
  const select = useCallback((id: number) => setPicked((old) => ({ ...old, [level]: id })), [level]);
  const color = useCallback((id: number) => {
    const p = byId.get(id)!;
    return metric === "chance" ? band(RISK, p.chance).color : band(INCIDENCE, per100k(p.cases, p.people)).color;
  }, [byId, metric]);
  const hover = useCallback((e: React.PointerEvent, id: number | null) => {
    const p = id ? byId.get(id) : undefined;
    if (!p) return hide();
    show(e, <TipRows title={level === "region" ? `Região de ${p.name}` : p.name} rows={[["Chance de surto", percent(p.chance), band(RISK, p.chance).color], ["Casos em 4 semanas", count(p.cases)], ["Por 100 mil hab.", decimal(per100k(p.cases, p.people))]]} />);
  }, [byId, level, show, hide]);

  return (
    <div className="situation">
      <Figures data={data} />
      <Panel
        title="Risco de surto" className="map-panel" note={metric === "chance" ? span(addWeeks(data.lastWeek, 1), 4) : four}
        tools={<><Segmented label="Nível" value={level} options={[["municipality", "Municípios"], ["region", "Regiões"]]} onChange={setLevel} /><Segmented label="Medida" value={metric} options={[["chance", "Chance"], ["rate", "Incidência"]]} onChange={setMetric} /></>}
      >
        <div className="map-box">
          <StateMap label={`Mapa do Rio Grande do Sul por ${level === "region" ? "região de saúde" : "município"}`} level={level} color={color} selected={chosen.id} onSelect={select} onHover={hover} />
          <Legend items={(metric === "chance" ? RISK : INCIDENCE).map((b) => ({ color: b.color, text: b.text }))} />
        </div>
        {tip}
      </Panel>
      <Panel title={level === "region" ? "Regiões de saúde" : "Municípios"} className="ranking" note={`Casos de ${four.replace(" – ", " a ")}, contra as 4 semanas antes`}>
        <Ranking key={level} places={places} selected={chosen.id} onSelect={select} />
      </Panel>
      <Panel title="Local selecionado" className="detail-panel"><Detail key={`${level}${chosen.id}`} level={level} place={chosen} lastWeek={data.lastWeek} lastComplete={lastComplete} /></Panel>
      <Panel title="Dengue por temporada" className="seasons" note="Escala logarítmica"
        tools={<Legend items={[{ color: "#a3d0ef", text: "Atual", line: true }, { color: "#d9634f", text: "2023/24", line: true }, { color: "#b98c2f", text: "2024/25", line: true }, { color: "#56616b", text: "Outras", line: true }]} />}>
        <Seasons dengue={data.dengue} />
      </Panel>
      <Panel title="Antecedência dos avisos" className="trust" note="Primeiros surtos de dengue avisados, por região">
        <LeadBars lead={scores.region.lead} />
      </Panel>
    </div>
  );
}

function Figures({ data }: { data: Snapshot }) {
  const { municipalities, regions, dengue, diseases, lastWeek } = data, { lastComplete, tally: [cases, before, , , deaths] } = diseases.dengue;
  const top = highest(municipalities), topRegion = highest(regions), risk = band(RISK, topRegion.chance);
  const watched = municipalities.filter((p) => p.chance >= 0.05).length, already = municipalities.filter((p) => p.already).length;
  return (
    <dl className="figures">
      <div><dt>Risco de dengue no estado</dt><dd><i style={{ background: risk.color }} />{risk.name}</dd><p>Até {percent(topRegion.chance)}, em {topRegion.name}</p></div>
      <div><dt>Notificações</dt><dd>{count(cases)}<Spark values={dengue.notified.slice(0, weeksBetween(dengue.first, lastComplete) + 1).slice(-26)} /></dd><p>{change(cases, before).text}, 4 semanas até {shortDate(addDays(lastComplete, 6))}</p></div>
      <div><dt>Municípios em atenção</dt><dd>{watched}<small>de {municipalities.length}</small></dd><p>Chance de 5% ou mais até {shortDate(addDays(lastWeek, 34))}</p></div>
      <div><dt>Já em nível de surto</dt><dd>{already}<small>de {municipalities.length}</small></dd><p>5 casos ou mais, e 100 por 100 mil</p></div>
      <div><dt>Maior chance de surto</dt><dd>{percent(top.chance)}</dd><p>{top.name}, {count(top.cases)} casos em 4 semanas</p></div>
      <div><dt>Mortes em 12 meses</dt><dd>{count(deaths)}</dd><p>Nos registros federais</p></div>
    </dl>
  );
}
