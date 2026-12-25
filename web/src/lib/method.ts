import type { Disease } from "./types";

/** Every public source, and the first year that was taken from it. */
export type Source = { key: string; name: string; by: string; url: string; since: number | null; /** Diseases whose forecast uses it. */ used: readonly Disease[]; /** How often, or how late. */ pace: string; about: string };
export const HEALTH = "Ministério da Saúde";
const EVERY = ["dengue", "covid", "mpox", "influenza", "rsv", "chikungunya", "zika"] as const, OPEN = "https://dadosabertos.saude.gov.br/dataset";
export const SOURCES: Source[] = [
  { key: "alerts", name: "Notificações de dengue", by: "InfoDengue", url: "https://info.dengue.mat.br", since: 2010, used: ["dengue"], pace: "1 semana de atraso", about: "Projeto da Fiocruz e da FGV. Conta as notificações de cada município, toda semana." },
  { key: "dengue", name: "Casos de dengue", by: HEALTH, url: `${OPEN}/arboviroses-dengue`, since: 2010, used: ["dengue", "chikungunya", "zika"], pace: "3 semanas de atraso", about: "Confere se o surto aconteceu, e mostra onde está o mosquito." },
  { key: "respiratory", name: "Casos respiratórios graves", by: HEALTH, url: `${OPEN}/srag-2019-a-2026`, since: 2012, used: ["covid", "influenza", "rsv"], pace: "3 semanas de atraso", about: "Internações e casos graves, com o vírus de cada um." },
  { key: "mpox", name: "Casos de mpox", by: HEALTH, url: `${OPEN}/mpox`, since: 2022, used: ["mpox"], pace: "3 semanas de atraso", about: "Confirmados em laboratório." },
  { key: "chikungunya", name: "Casos de chikungunya", by: HEALTH, url: `${OPEN}/arboviroses-febre-de-chikungunya`, since: 2014, used: ["chikungunya", "zika"], pace: "3 semanas de atraso", about: "Todos os notificados, menos os descartados." },
  { key: "zika", name: "Casos de zika", by: HEALTH, url: `${OPEN}/arboviroses-zika-virus`, since: 2015, used: ["zika", "chikungunya"], pace: "3 semanas de atraso", about: "Todos os notificados, menos os descartados." },
  { key: "people", name: "População e mapas", by: "IBGE", url: "https://servicodados.ibge.gov.br/api/docs", since: 2010, used: EVERY, pace: "ano a ano", about: "Habitantes de cada município e os limites desenhados no mapa." },
  { key: "climate", name: "Clima", by: "NASA POWER", url: "https://power.larc.nasa.gov", since: 2010, used: ["dengue"], pace: "temperatura habitual", about: "Na dengue entra a temperatura habitual do lugar. O clima da semana foi testado em todas e não ajudou." },
  { key: "altitude", name: "Altitude", by: "Open-Meteo", url: "https://open-meteo.com", since: null, used: ["dengue"], pace: "por município", about: "Quanto mais alto e frio, mais difícil para o mosquito." },
  { key: "ocean", name: "El Niño", by: "NOAA", url: "https://www.cpc.ncep.noaa.gov", since: 2010, used: [], pace: "testado, não ajudou", about: "Testado em todas as doenças. Não melhorou nenhuma." },
];

/** What the models may look at. The last two were tried and left out of all of them. */
export const SIGNALS = {
  own: "Casos daqui", around: "Casos ao redor", country: "Casos no Brasil", season: "Época do ano", past: "História do lugar", people: "População",
  mosquito: "Casos de dengue", tests: "Exames positivos", hospital: "Internações", place: "Altitude e calor", weather: "Clima da semana", ocean: "El Niño",
} as const;
type Signal = keyof typeof SIGNALS;
const COMMON: Signal[] = ["own", "around", "country", "season", "past", "people"], LUNGS: Signal[] = [...COMMON, "tests", "hospital"], BITES: Signal[] = [...COMMON, "mosquito"];

export type Recipe = {
  /** What is counted as a case. */ counts: string; where: string; model: string; learns: string;
  /** The first year of cases that the model learns from. */ since: number;
  idea: string; signals: readonly Signal[]; misses: string;
};
export const RECIPES: Record<Disease, Recipe> = {
  dengue: {
    counts: "Toda notificação que o InfoDengue reúne. Se houve surto, quem diz são os casos prováveis do Ministério", where: "Município e região de saúde",
    model: "Por município, média de uma regressão logística e de árvores de decisão. Por região, só a regressão", learns: "Os 497 municípios do estado, desde 2010", since: 2010,
    idea: "O que já circula aqui e nos vizinhos, a época do ano, e se o lugar é quente o bastante para o mosquito.", signals: ["own", "around", "season", "past", "people", "place"],
    misses: "Em cidade pequena, um surto pode ser de seis casos, e muitas vezes não há nenhum antes. O modelo também não sabe das ações contra o mosquito.",
  },
  covid: {
    counts: "Só internações e casos graves. Os leves não são contados", where: "Região de saúde", model: "Média de uma regressão logística e de árvores de decisão", learns: "Regiões de todo o Brasil, com peso maior para o estado, desde 2020", since: 2020,
    idea: "As ondas não têm época certa. O que conta é o ritmo de alta aqui, em volta e no país, e a distância do último pico.", signals: LUNGS,
    misses: "É uma doença difícil: as ondas mudam de época todo ano e os casos graves caem ano a ano. O modelo não sabe das campanhas de vacinação.",
  },
  mpox: {
    counts: "Só os confirmados em laboratório", where: "Macrorregião, para não apontar ninguém", model: "Média de duas regressões logísticas", learns: "As 7 macrorregiões do estado, com casos desde 2022", since: 2022,
    idea: "São poucos casos. A chance parte da população de cada lugar e de quantos casos o estado e o país têm agora.", signals: ["around", "country", "season", "past", "people"],
    misses: "Há poucos casos para aprender. No teste, todos os avisos foram para a macrorregião Metropolitana.",
  },
  influenza: {
    counts: "Só internações e casos graves. Os leves não são contados", where: "Região de saúde", model: "Média de duas regressões logísticas, uma do estado e uma do país", learns: "Regiões de todo o Brasil, com peso maior para o estado, desde 2012", since: 2012,
    idea: "A época do ano decide, e só muitos invernos seguidos mostram bem qual é.", signals: LUNGS,
    misses: "Em 2020 e 2021 a gripe quase sumiu, e esses anos não dizem o que é um inverno comum. O modelo não sabe das campanhas de vacinação.",
  },
  rsv: {
    counts: "Só internações e casos graves. Os leves não são contados", where: "Região de saúde", model: "Média de uma regressão logística e de árvores de decisão", learns: "Regiões de todo o Brasil, com peso maior para o estado, desde 2012", since: 2012,
    idea: "O vírus se comporta de modo parecido em todo lugar, então o país inteiro ensina o que esperar aqui.", signals: LUNGS,
    misses: "Desde dezembro de 2025 as gestantes são vacinadas. Os casos graves em bebês de até seis meses no estado caíram de 1.245 para 290 entre os primeiros semestres de 2025 e 2026, e o modelo só percebe isso pelos casos.",
  },
  chikungunya: {
    counts: "Todos os notificados, menos os descartados", where: "Região de saúde", model: "Média de uma regressão logística e de árvores de decisão", learns: "Regiões de todo o Brasil, com peso maior para o estado, desde 2014", since: 2014,
    idea: "O mosquito é o mesmo da dengue, que é bem mais comum e mostra onde ele está.", signals: BITES,
    misses: "São poucos casos no estado, e mais da metade das altas chega sem aviso. O modelo não sabe das ações contra o mosquito.",
  },
  zika: {
    counts: "Todos os notificados, menos os descartados", where: "Região de saúde", model: "Média de uma regressão logística e de árvores de decisão", learns: "Regiões de todo o Brasil, com peso maior para o estado, desde 2019", since: 2019,
    idea: "Quase não há casos no estado. A chance vem do país, da dengue e da época do ano.", signals: BITES,
    misses: "São tão poucos casos que a previsão pouco ajuda: ela acerta quase o mesmo que olhar só a época do ano.",
  },
};
