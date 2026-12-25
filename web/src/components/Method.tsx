"use client";

import { useState } from "react";
import { count, longDate } from "@/lib/format";
import { DISEASE, RISK, ruleText } from "@/lib/scales";
import { DISEASES } from "@/lib/places";
import { ruleOf, skillOf, type AllScores } from "@/lib/situation";
import type { Level, Snapshot } from "@/lib/types";
import { Mark } from "./Alerts";
import { Confidence } from "./brand";
import { Honesty, LeadDots } from "./charts";
import { Scroll } from "./Scroll";
import { Panel, Segmented } from "./ui";

const SOURCES = [
  ["InfoDengue", "https://info.dengue.mat.br"], ["Dengue, Ministério da Saúde", "https://dadosabertos.saude.gov.br/dataset/arboviroses-dengue"],
  ["Chikungunya", "https://dadosabertos.saude.gov.br/dataset/arboviroses-febre-de-chikungunya"], ["Zika", "https://dadosabertos.saude.gov.br/dataset/arboviroses-zika-virus"],
  ["Casos respiratórios graves", "https://dadosabertos.saude.gov.br/dataset/srag-2019-a-2026"], ["Mpox", "https://dadosabertos.saude.gov.br/dataset/mpox"],
  ["População e mapas, IBGE", "https://servicodados.ibge.gov.br/api/docs"], ["Clima, NASA POWER", "https://power.larc.nasa.gov"],
];
const two = (value: number) => value.toFixed(2).replace(".", ",");

export function Method({ scores, data }: { scores: AllScores; data: Snapshot }) {
  const [level, setLevel] = useState<Level>("region"), [table, setTable] = useState<"all" | "dengue">("all");
  const s = scores.dengue[level], tools = <Segmented label="Nível" value={level} options={[["region", "Regiões"], ["municipality", "Municípios"]]} onChange={setLevel} />;
  return (
    <div className="method">
      <section className="panel" aria-label="Como a previsão é feita">
        <Scroll className="prose">
          <h3>O que é um caso</h3>
          <p>Dengue são as notificações que o InfoDengue reúne. Chikungunya e zika são casos prováveis: todos os notificados, menos os descartados. Covid, influenza e VSR são só internações e casos graves, porque os casos leves não são contados. Mpox são casos confirmados em laboratório, por macrorregião, para não apontar ninguém.</p>
          <p>As semanas mais novas ficam fora das contas, porque ainda estão chegando: duas na dengue, três nas outras. Nas previsões elas entram, com o atraso levado em conta. No histórico mês a mês, uma semana que cai em dois meses é dividida pelos dias de cada um.</p>
          <h3>O que é previsto</h3>
          <p>A chance de cada lugar passar de um limite em quatro semanas. Na dengue, o limite de 100 casos por 100 mil habitantes é o que o Ministério da Saúde usa para incidência média. Nas outras doenças não há limite oficial, e os da tabela ao lado são deste estudo.</p>
          <h3>De onde vem</h3>
          <p>O InfoDengue conta as notificações de dengue de cada semana, e por isso ela tem previsão por município. Os registros do Ministério da Saúde chegam semanas depois: eles são o gabarito da dengue e a única fonte das outras doenças, que têm previsão por região de saúde. O último caso provável de dengue no arquivo federal é da semana de {longDate(data.lastProbable)}.</p>
          <h3>O que os modelos olham</h3>
          <p>Casos recentes do lugar, casos ao redor, época do ano, história do lugar e população. Na dengue, também altitude e temperatura habitual. Cada doença ficou com o que funcionou melhor no teste. Na influenza e na mpox, foi só a época do ano e a história do lugar. Clima da semana e El Niño foram testados na dengue e não melhoraram a previsão.</p>
          <h3>Como foi testado</h3>
          <p>Cada temporada de dengue desde 2018/19 foi prevista por um modelo treinado só com as anteriores. Nas outras doenças, cada semana desde 2023 foi prevista só com o que se sabia até ela. As semanas mais novas entram incompletas, como estavam na época. Nas outras doenças, a receita foi comparada nos mesmos anos do teste, então o acerto real pode ser um pouco menor.</p>
          <h3>Onde a previsão erra</h3>
          <p>Em cidades pequenas, um surto de dengue pode ser de seis casos, e muitas vezes não há nenhum antes. Na zika são tão poucos casos que a previsão pouco ajuda. Na covid também: as ondas mudam de época todo ano e os casos graves caem ano a ano, então as chances costumam sair altas demais. Nenhum modelo conhece campanhas de vacinação nem ações contra o mosquito.</p>
          <h3>Alertas</h3>
          <ul className="levels">
            <li><Mark grade="critical" /><b>Grave</b><span>o limite já foi passado, com 10 casos ou mais em 4 semanas</span></li>
            <li><Mark grade="serious" /><b>Alerta</b><span>limite passado com menos de 10 casos, ou chance de 50% ou mais</span></li>
            <li><Mark grade="warning" /><b>Atenção</b><span>chance de 20% ou mais, ou casos que dobraram e são 10 ou mais</span></li>
          </ul>
          <h3>Níveis de risco</h3>
          <ul className="levels">{RISK.map((r) => <li key={r.name}><i style={{ background: r.color }} /><b>{r.name}</b><span>{r.text}</span></li>)}</ul>
          <p>Os nomes dos níveis são deste estudo, não de um órgão de saúde.</p>
          <h3>Atualização e fontes</h3>
          <p>Os dados são refeitos toda terça e sexta de manhã. As previsões publicadas não são alteradas depois.</p>
          <p className="links">{SOURCES.map(([name, url]) => <a key={url} href={url} target="_blank" rel="noreferrer">{name}</a>)}</p>
        </Scroll>
      </section>
      <Panel title="Dengue: a chance se confirma?" note="Dentro da moldura, acertou em cheio" tools={tools}><Honesty bands={s.bands} /></Panel>
      <Panel title="Dengue: antecedência dos avisos" note={`${count(s.lead[0].outbreaks)} primeiros surtos`} tools={tools}><LeadDots lead={s.lead} /><p className="aside">Parte dos primeiros surtos de cada temporada que teve chance de 10% ou mais antes, sem contar lugares que já pareciam em surto.</p></Panel>
      <Panel title="Acerto no teste" className="versus" note="Precisão média, de 0 a 1. Quanto maior, melhor"
        tools={<>{table === "dengue" && tools}<Segmented label="Tabela" value={table} options={[["all", "Todas as doenças"], ["dengue", "Dengue por temporada"]]} onChange={setTable} /></>}>
        {table === "all" ? <Scroll><table>
          <thead><tr><th className="name">Doença</th><th className="name">O que é previsto</th><th>Só a época do ano</th><th>Só os casos atuais</th><th>Previsão</th><th>Confiança</th></tr></thead>
          <tbody>{DISEASES.map((d) => {
            const g = scores.dengue.region, m = d === "dengue" ? { calendar: g.all.methods.calendar, current: g.all.methods.current, model: g.all.methods[g.method] } : scores.others[d].methods;
            return <tr key={d}><td className="name">{DISEASE[d].name}</td><td className="name rule">{ruleText(d, ruleOf(d, scores))}</td><td>{two(m.calendar.precision)}</td><td>{two(m.current.precision)}</td><td className="best">{two(m.model.precision)}</td><td><Confidence name={skillOf(d, scores).name} /></td></tr>;
          })}</tbody>
        </table></Scroll> : <>
        <Scroll><table>
          <thead><tr><th className="name">Temporada</th><th>Surtos</th><th>Só a época do ano</th><th>Só os casos atuais</th><th>Modelo</th></tr></thead>
          <tbody>
            {([["Todas", s.all], ["Só surtos novos", s.new]] as const).map(([name, g]) => <tr key={name} className="sum"><td className="name">{name}</td><td>{count(g.outbreaks)}</td><td>{two(g.methods.calendar.precision)}</td><td>{two(g.methods.current.precision)}</td><td className="best">{two(g.methods[s.method].precision)}</td></tr>)}
            {Object.entries(s.all.seasons).map(([season, row]) => <tr key={season}><td className="name">{Number(season) - 1}/{season.slice(2)}</td><td>{count(row.outbreaks)}</td><td>{two(row.calendar.precision)}</td><td>{two(row.current.precision)}</td><td className="best">{two(row[s.method].precision)}</td></tr>)}
          </tbody>
        </table></Scroll>
        <p className="aside">Os surtos são contados por semana: um surto de oito semanas conta oito vezes.</p></>}
      </Panel>
    </div>
  );
}
