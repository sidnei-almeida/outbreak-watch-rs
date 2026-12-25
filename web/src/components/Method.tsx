"use client";

import { useState } from "react";
import { count, longDate } from "@/lib/format";
import { RISK } from "@/lib/scales";
import rsvScores from "@/data/scores-rsv.json";
import type { Level, RsvScores, Scores, Snapshot } from "@/lib/types";
import { Honesty, LeadBars } from "./charts";
import { Panel, Segmented } from "./ui";

const SOURCES = [
  ["InfoDengue", "https://info.dengue.mat.br"], ["Dengue, Ministério da Saúde", "https://dadosabertos.saude.gov.br/dataset/arboviroses-dengue"],
  ["Chikungunya", "https://dadosabertos.saude.gov.br/dataset/arboviroses-febre-de-chikungunya"], ["Zika", "https://dadosabertos.saude.gov.br/dataset/arboviroses-zika-virus"],
  ["Casos respiratórios graves", "https://dadosabertos.saude.gov.br/dataset/srag-2019-a-2026"], ["Mpox", "https://dadosabertos.saude.gov.br/dataset/mpox"],
  ["População e mapas, IBGE", "https://servicodados.ibge.gov.br/api/docs"], ["Clima, NASA POWER", "https://power.larc.nasa.gov"],
];
const two = (value: number) => value.toFixed(2).replace(".", ",");

const rsv = rsvScores as unknown as RsvScores;

export function Method({ scores, data }: { scores: Record<Level, Scores>; data: Snapshot }) {
  const [level, setLevel] = useState<Level>("region");
  const s = scores[level], tools = <Segmented label="Nível" value={level} options={[["region", "Regiões"], ["municipality", "Municípios"]]} onChange={setLevel} />;
  return (
    <div className="method">
      <Panel title="Como a previsão é feita">
        <div className="scroll prose">
          <h3>O que é um caso</h3>
          <p>Dengue são as notificações que o InfoDengue reúne. Chikungunya e zika são casos prováveis: todos os notificados, menos os descartados. Covid, influenza e VSR são só internações e casos graves, porque os casos leves não são contados. Mpox são casos confirmados em laboratório, por macrorregião, para não apontar ninguém.</p>
          <p>As semanas mais novas ficam fora das contas, porque ainda estão chegando: duas na dengue, três nas outras. Na previsão da dengue elas entram, com o atraso descontado.</p>
          <h3>O que é um surto de dengue</h3>
          <p>Um surto são pelo menos 100 casos prováveis por 100 mil habitantes em quatro semanas, e no mínimo cinco casos. O primeiro número é o limite que o Ministério da Saúde usa para incidência média.</p>
          <h3>A previsão do VSR</h3>
          <p>Para as regiões de saúde, o painel também dá a chance de um mês em alta de VSR, o vírus por trás da maioria das bronquiolites: {rsv.rate} ou mais casos graves por 100 mil habitantes em quatro semanas, e no mínimo {rsv.cases}. Esse limite é deste estudo. No teste de 2023 a 2026, a precisão média foi {two(rsv.all.model.precision)}, contra {two(rsv.all.calendar.precision)} de olhar só a época do ano. O ganho veio de 2025 e 2026. Nos dois anos antes, os dois quase empataram.</p>
          <p>Influenza, covid e chikungunya foram testadas do mesmo jeito e não ganharam com clareza de regras simples. Mpox e zika têm poucos casos no estado para um modelo aprender.</p>
          <h3>De onde vem</h3>
          <p>O InfoDengue conta as notificações de cada semana. Os registros do Ministério da Saúde chegam semanas depois e dizem quais eram casos prováveis: eles são o gabarito. O último caso provável no arquivo federal é da semana de {longDate(data.dengue.lastProbable)}.</p>
          <h3>O que o modelo olha</h3>
          <p>Casos recentes do lugar, casos nas cidades vizinhas e na região, época do ano, epidemias passadas, altitude, população e temperatura habitual. Clima da semana, El Niño e dados de Santa Catarina e do Paraná foram testados e não melhoraram a previsão.</p>
          <h3>Como foi testado</h3>
          <p>Cada temporada, de outubro a setembro, foi prevista por um modelo treinado só com as anteriores. As semanas mais novas entram incompletas, como estavam na época.</p>
          <h3>Onde ele erra</h3>
          <p>Em cidades pequenas, um surto pode ser de seis casos, e muitas vezes não há nenhum caso antes. Ali a previsão por região é mais confiável. O modelo também não conhece campanhas de vacinação nem ações contra o mosquito.</p>
          <h3>Níveis de risco</h3>
          <ul className="levels">{RISK.map((r) => <li key={r.name}><i style={{ background: r.color }} /><b>{r.name}</b><span>{r.text}</span></li>)}</ul>
          <p>Os nomes dos níveis são deste estudo, não de um órgão de saúde.</p>
          <h3>Atualização e fontes</h3>
          <p>Os dados são refeitos toda terça e sexta de manhã. As previsões publicadas não são alteradas depois.</p>
          <p className="links">{SOURCES.map(([name, url]) => <a key={url} href={url} target="_blank" rel="noreferrer">{name}</a>)}</p>
        </div>
      </Panel>
      <Panel title="A chance prevista se confirma?" note="Na diagonal, sim" tools={tools}><Honesty bands={s.bands} /></Panel>
      <Panel title="Antecedência dos avisos" note={`${count(s.lead[0].outbreaks)} primeiros surtos`} tools={tools}><LeadBars lead={s.lead} /><p className="aside">Parte dos primeiros surtos de cada temporada que teve chance de 10% ou mais antes, sem contar lugares que já pareciam em surto.</p></Panel>
      <Panel title="Contra regras simples" className="versus" note="Precisão média, de 0 a 1. Quanto maior, melhor" tools={tools}>
        <div className="scroll"><table>
          <thead><tr><th className="name">Temporada</th><th>Surtos</th><th>Só a época do ano</th><th>Só os casos atuais</th><th>Modelo</th></tr></thead>
          <tbody>
            {([["Todas", s.all], ["Só surtos novos", s.new]] as const).map(([name, g]) => <tr key={name} className="sum"><td className="name">{name}</td><td>{count(g.outbreaks)}</td><td>{two(g.methods.calendar.precision)}</td><td>{two(g.methods.current.precision)}</td><td className="best">{two(g.methods[s.method].precision)}</td></tr>)}
            {Object.entries(s.all.seasons).map(([season, row]) => <tr key={season}><td className="name">{Number(season) - 1}/{season.slice(2)}</td><td>{count(row.outbreaks)}</td><td>{two(row.calendar.precision)}</td><td>{two(row.current.precision)}</td><td className="best">{two(row[s.method].precision)}</td></tr>)}
          </tbody>
        </table></div>
        <p className="aside">Os surtos são contados por semana: um surto de oito semanas conta oito vezes.</p>
      </Panel>
    </div>
  );
}
