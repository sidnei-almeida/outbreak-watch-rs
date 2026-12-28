"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { COOKIE, LANGS, speak, type Lang, type Say } from "@/lib/say";
import { Pin } from "./Pin";

const Spoken = createContext<{ say: Say; choose: (lang: Lang) => void } | null>(null);
/** The language that the page came in, and the one that the reader changes it to. */
export function Speaks({ first, children }: { first: Lang; children: React.ReactNode }) {
  const [lang, setLang] = useState(first);
  const choose = useCallback((next: Lang) => {
    document.cookie = `${COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = next === "pt" ? "pt-BR" : "en";
    // An address that asks for a language would bring it back on the next visit, against what was chosen.
    if (/^\/(pt|en)(?=\/|$)/.test(location.pathname)) history.replaceState(null, "", location.pathname.replace(/^\/(pt|en)/, "") || "/");
    setLang(next);
  }, []);
  const value = useMemo(() => ({ say: speak(lang), choose }), [lang, choose]);
  return <Spoken value={value}>{children}</Spoken>;
}
const useSpoken = () => { const spoken = useContext(Spoken); if (!spoken) throw new Error("Nothing can be said outside of Speaks"); return spoken; };
/** What everything on screen is written with. */
export const useSay = () => useSpoken().say;

const NAMES: Record<Lang, string> = { pt: "Português", en: "English" };
/** The change of language: nothing else on the screen changes with it. */
export function Languages() {
  const { say, choose } = useSpoken();
  return <span className="segmented langs" role="group" aria-label={say.t("Idioma", "Language")}>{LANGS.map((l) => <button key={l} type="button" lang={l} aria-label={NAMES[l]} aria-pressed={say.lang === l} onClick={() => choose(l)}>{l}</button>)}<Pin on={say.lang} /></span>;
}
