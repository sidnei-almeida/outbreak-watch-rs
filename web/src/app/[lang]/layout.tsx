import type { Metadata, Viewport } from "next";
import { Bitter, Doto, Geist, Geist_Mono } from "next/font/google";
import { notFound } from "next/navigation";
import { Speaks } from "@/components/Say";
import { PageBar } from "@/components/Scroll";
import { isLang, LANGS, speak } from "@/lib/say";
import { HEAT_LINE } from "@/lib/scales";
import "../globals.css";

// Numbers are dots, titles are a thin slab, labels are monospaced, and everything that is read is Geist.
const dots = Doto({ variable: "--font-dots", subsets: ["latin"], axes: ["ROND"] });
const slab = Bitter({ variable: "--font-slab", subsets: ["latin"] });
const sans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-mono", subsets: ["latin"] });
type Props = { params: Promise<{ lang: string }> };

export const generateStaticParams = () => LANGS.map((lang) => ({ lang }));

const title = "Outbreak Watch RS";
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params, { t } = speak(isLang(lang) ? lang : "en");
  const description = t("Previsão, alertas e histórico mês a mês de sete doenças no Rio Grande do Sul, com dados públicos de saúde.", "Forecasts, alerts and month-by-month history for seven diseases in Rio Grande do Sul, Brazil, built on public health data.");
  return {
    metadataBase: new URL("https://outbreak-watch-rs.vercel.app"),
    title,
    description,
    // The plain address answers in Portuguese to whoever asks for no language, as search engines do, so English is found at its own.
    alternates: { canonical: t("/", "/en"), languages: { "pt-BR": "/", en: "/en", "x-default": "/" } },
    openGraph: { title, description, url: t("/", "/en"), siteName: title, locale: t("pt_BR", "en_GB"), type: "website", images: [{ url: "/opengraph-image.jpg", width: 1200, height: 630, alt: t("Rio Grande do Sul em relevo, feito de fios brancos sobre preto, com um único pico aceso em âmbar", "Rio Grande do Sul in relief, made of white threads on black, with a single peak lit in amber") }] },
    twitter: { card: "summary_large_image" },
    // The page is already dark; this keeps the Dark Reader extension from recolouring it.
    other: { "darkreader-lock": "true" },
  };
}

export const viewport: Viewport = { themeColor: "#000000", colorScheme: "dark" };

export default async function Layout({ children, params }: Props & { children: React.ReactNode }) {
  const { lang } = await params; if (!isLang(lang)) notFound();
  return (
    <html lang={lang === "pt" ? "pt-BR" : "en"} style={{ "--heat": HEAT_LINE } as React.CSSProperties} className={[dots, slab, sans, mono].map((f) => f.variable).join(" ")}>
      <body><Speaks first={lang}>{children}</Speaks><PageBar /></body>
    </html>
  );
}
