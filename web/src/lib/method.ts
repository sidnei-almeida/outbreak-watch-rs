import { each } from "./say";
import type { Disease } from "./types";

/** Every public source, and the first year that was taken from it. */
export type Source = { key: string; name: string; by: string; /** Several sources of one institution. */ group?: string; url: string; since: number | null; /** Diseases whose forecast uses it. */ used: readonly Disease[]; /** How often, or how late. */ pace: string; about: string };
export const HEALTH = "health";
const EVERY = ["dengue", "covid", "mpox", "influenza", "rsv", "chikungunya", "zika"] as const, OPEN = "https://dadosabertos.saude.gov.br/dataset";
export const sourcesOf = each(({ t }): Source[] => {
  const ministry = { by: t("Ministério da Saúde", "Ministry of Health"), group: HEALTH, pace: t("3 semanas de atraso", "3 weeks behind") } as const, all = t("Todos os notificados, menos os descartados.", "Every notified case, except those ruled out.");
  return [
    { key: "alerts", name: t("Notificações de dengue", "Dengue notifications"), by: "InfoDengue", url: "https://info.dengue.mat.br", since: 2010, used: ["dengue"], pace: t("1 semana de atraso", "1 week behind"), about: t("Projeto da Fiocruz e da FGV. Conta as notificações de cada município, toda semana.", "A project of Fiocruz and FGV. It counts the notifications of each municipality, every week.") },
    { key: "dengue", name: t("Casos de dengue", "Dengue cases"), ...ministry, url: `${OPEN}/arboviroses-dengue`, since: 2010, used: ["dengue", "chikungunya", "zika"], about: t("Confere se o surto aconteceu, e mostra onde está o mosquito.", "It tells whether the outbreak happened, and shows where the mosquito is.") },
    { key: "respiratory", name: t("Casos respiratórios graves", "Severe respiratory cases"), ...ministry, url: `${OPEN}/srag-2019-a-2026`, since: 2012, used: ["covid", "influenza", "rsv"], about: t("Internações e casos graves, com o vírus de cada um.", "Hospital stays and severe cases, with the virus behind each one.") },
    { key: "mpox", name: t("Casos de mpox", "Mpox cases"), ...ministry, url: `${OPEN}/mpox`, since: 2022, used: ["mpox"], about: t("Confirmados em laboratório.", "Confirmed by a laboratory.") },
    { key: "chikungunya", name: t("Casos de chikungunya", "Chikungunya cases"), ...ministry, url: `${OPEN}/arboviroses-febre-de-chikungunya`, since: 2014, used: ["chikungunya", "zika"], about: all },
    { key: "zika", name: t("Casos de zika", "Zika cases"), ...ministry, url: `${OPEN}/arboviroses-zika-virus`, since: 2015, used: ["zika", "chikungunya"], about: all },
    { key: "people", name: t("População e mapas", "Population and maps"), by: "IBGE", url: "https://servicodados.ibge.gov.br/api/docs", since: 2010, used: EVERY, pace: t("ano a ano", "yearly"), about: t("Habitantes de cada município e os limites desenhados no mapa.", "The people of each municipality, and the borders drawn on the map.") },
    { key: "climate", name: t("Clima", "Climate"), by: "NASA POWER", url: "https://power.larc.nasa.gov", since: 2010, used: ["dengue"], pace: t("temperatura habitual", "usual temperature"), about: t("Na dengue entra a temperatura habitual do lugar. O clima da semana foi testado em todas e não ajudou.", "Dengue uses the usual temperature of each place. The week’s weather was tested for every disease and did not help.") },
    { key: "altitude", name: "Altitude", by: "Open-Meteo", url: "https://open-meteo.com", since: null, used: ["dengue"], pace: t("por município", "by municipality"), about: t("Quanto mais alto e frio, mais difícil para o mosquito.", "The higher and colder, the harder for the mosquito.") },
    { key: "ocean", name: "El Niño", by: "NOAA", url: "https://www.cpc.ncep.noaa.gov", since: 2010, used: [], pace: t("testado, não ajudou", "tested, did not help"), about: t("Testado em todas as doenças. Não melhorou nenhuma.", "Tested on every disease. It improved none of them.") },
  ];
});

/** What the models may look at. The last two were tried and left out of all of them. */
export const signalsOf = each(({ t }) => ({
  own: t("Casos daqui", "Cases here"), around: t("Casos ao redor", "Cases nearby"), country: t("Casos no Brasil", "Cases in Brazil"), season: t("Época do ano", "Time of year"), past: t("História do lugar", "History of the place"), people: t("População", "Population"),
  mosquito: t("Casos de dengue", "Dengue cases"), tests: t("Exames positivos", "Positive tests"), hospital: t("Internações", "Hospital stays"), place: t("Altitude e calor", "Altitude and heat"), weather: t("Clima da semana", "Weekly weather"), ocean: "El Niño",
}));
type Signal = keyof ReturnType<typeof signalsOf>;
const COMMON: Signal[] = ["own", "around", "country", "season", "past", "people"], LUNGS: Signal[] = [...COMMON, "tests", "hospital"], BITES: Signal[] = [...COMMON, "mosquito"];

export type Recipe = {
  /** What is counted as a case. */ counts: string; where: string; model: string; learns: string;
  /** The first year of cases that the model learns from. */ since: number;
  idea: string; signals: readonly Signal[]; misses: string;
};
export const recipesOf = each(({ t }): Record<Disease, Recipe> => {
  const region = t("Região de saúde", "Health region"), severe = t("Só internações e casos graves. Os leves não são contados", "Only hospital stays and severe cases. Mild ones are not counted"), notified = t("Todos os notificados, menos os descartados", "Every notified case, except those ruled out");
  const mixed = t("Média de uma regressão logística e de árvores de decisão", "The average of a logistic regression and decision trees"), brazil = (year: number) => ({ learns: t(`Regiões de todo o Brasil, com peso maior para o estado, desde ${year}`, `Regions all over Brazil since ${year}, with more weight on the state`), since: year });
  return {
    dengue: {
      counts: t("Toda notificação que o InfoDengue reúne. Se houve surto, quem diz são os casos prováveis do Ministério", "Every notification that InfoDengue gathers. Whether there was an outbreak is judged by the Ministry’s probable cases"), where: t("Município e região de saúde", "Municipality and health region"),
      model: t("Por município, média de uma regressão logística e de árvores de decisão. Por região, só a regressão", "By municipality, the average of a logistic regression and decision trees. By region, only the regression"), learns: t("Os 497 municípios do estado, desde 2010", "The 497 municipalities of the state, since 2010"), since: 2010,
      idea: t("O que já circula aqui e nos vizinhos, a época do ano, e se o lugar é quente o bastante para o mosquito.", "What is already going around here and nearby, the time of year, and whether the place is warm enough for the mosquito."), signals: ["own", "around", "season", "past", "people", "place"],
      misses: t("Em cidade pequena, um surto pode ser de seis casos, e muitas vezes não há nenhum antes. O modelo também não sabe das ações contra o mosquito.", "In a small town an outbreak can be six cases, often with none before them. The model does not know about mosquito control either."),
    },
    covid: {
      counts: severe, where: region, model: mixed, ...brazil(2020),
      idea: t("As ondas não têm época certa. O que conta é o ritmo de alta aqui, em volta e no país, e a distância do último pico.", "The waves have no fixed season. What counts is how fast cases are growing here, nearby and in the country, and how long ago the last peak was."), signals: LUNGS,
      misses: t("É uma doença difícil: as ondas mudam de época todo ano e os casos graves caem ano a ano. O modelo não sabe das campanhas de vacinação.", "A hard disease: its waves come at a different time every year, and severe cases fall year after year. The model does not know about vaccination campaigns."),
    },
    mpox: {
      counts: t("Só os confirmados em laboratório", "Only cases confirmed by a laboratory"), where: t("Macrorregião, para não apontar ninguém", "Macroregion, so that nobody is singled out"), model: t("Média de duas regressões logísticas", "The average of two logistic regressions"), learns: t("As 7 macrorregiões do estado, com casos desde 2022", "The 7 macroregions of the state, with cases since 2022"), since: 2022,
      idea: t("São poucos casos. A chance parte da população de cada lugar e de quantos casos o estado e o país têm agora.", "There are few cases. The chance starts from the population of each place and how many cases the state and the country have now."), signals: ["around", "country", "season", "past", "people"],
      misses: t("Há poucos casos para aprender. No teste, todos os avisos foram para a macrorregião Metropolitana.", "There are few cases to learn from. In the test, every alert was for the Metropolitan macroregion."),
    },
    influenza: {
      counts: severe, where: region, model: t("Média de duas regressões logísticas, uma do estado e uma do país", "The average of two logistic regressions, one of the state and one of the country"), ...brazil(2012),
      idea: t("A época do ano decide, e só muitos invernos seguidos mostram bem qual é.", "The time of year decides, and it takes many winters in a row to show it well."), signals: LUNGS,
      misses: t("Em 2020 e 2021 a gripe quase sumiu, e esses anos não dizem o que é um inverno comum. O modelo não sabe das campanhas de vacinação.", "In 2020 and 2021 the flu almost vanished, and those years do not show what a normal winter is like. The model does not know about vaccination campaigns."),
    },
    rsv: {
      counts: severe, where: region, model: mixed, ...brazil(2012),
      idea: t("O vírus se comporta de modo parecido em todo lugar, então o país inteiro ensina o que esperar aqui.", "The virus behaves much the same everywhere, so the whole country teaches what to expect here."), signals: LUNGS,
      misses: t("Desde dezembro de 2025 as gestantes são vacinadas. Os casos graves em bebês de até seis meses no estado caíram de 1.245 para 290 entre os primeiros semestres de 2025 e 2026, e o modelo só percebe isso pelos casos.", "Pregnant women have been vaccinated since December 2025. Severe cases in babies up to six months old in the state fell from 1,245 to 290 between the first halves of 2025 and 2026, and the model only learns that from the counts."),
    },
    chikungunya: {
      counts: notified, where: region, model: mixed, ...brazil(2014),
      idea: t("O mosquito é o mesmo da dengue, que é bem mais comum e mostra onde ele está.", "It spreads by the same mosquito as dengue, which is far more common and shows where the mosquito is."), signals: BITES,
      misses: t("São poucos casos no estado, e mais da metade das altas chega sem aviso. O modelo não sabe das ações contra o mosquito.", "There are few cases in the state, and more than half of the surges come without an alert. The model does not know about mosquito control."),
    },
    zika: {
      counts: notified, where: region, model: mixed, ...brazil(2019),
      idea: t("Quase não há casos no estado. A chance vem do país, da dengue e da época do ano.", "There are almost no cases in the state. The chance comes from the country, from dengue and from the time of year."), signals: BITES,
      misses: t("São tão poucos casos que a previsão pouco ajuda: ela acerta quase o mesmo que olhar só a época do ano.", "There are so few cases that the forecast helps little: it does about as well as looking only at the time of year."),
    },
  };
});
