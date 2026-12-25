import type { Metadata, Viewport } from "next";
import { Bitter, Doto, Geist, Geist_Mono } from "next/font/google";
import { PageBar } from "@/components/Scroll";
import { HEAT_LINE } from "@/lib/scales";
import "./globals.css";

// Numbers are dots, titles are a thin slab, labels are monospaced, and everything that is read is Geist.
const dots = Doto({ variable: "--font-dots", subsets: ["latin"], axes: ["ROND"] });
const slab = Bitter({ variable: "--font-slab", subsets: ["latin"] });
const sans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-mono", subsets: ["latin"] });

const title = "Outbreak Watch RS", description = "Previsão, alertas e histórico mês a mês de sete doenças no Rio Grande do Sul, com dados públicos de saúde.";
export const metadata: Metadata = {
  metadataBase: new URL("https://outbreak-watch-rs.vercel.app"),
  title,
  description,
  openGraph: { title, description, url: "/", siteName: title, locale: "pt_BR", type: "website" },
  // The page is already dark; this keeps the Dark Reader extension from recolouring it.
  other: { "darkreader-lock": "true" },
};

export const viewport: Viewport = { themeColor: "#000000", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" style={{ "--heat": HEAT_LINE } as React.CSSProperties} className={[dots, slab, sans, mono].map((f) => f.variable).join(" ")}>
      <body>{children}<PageBar /></body>
    </html>
  );
}
