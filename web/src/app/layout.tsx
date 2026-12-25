import type { Metadata, Viewport } from "next";
import { Bitter, Doto, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

// Numbers are dots, titles are a thin slab, labels are monospaced, and everything that is read is Geist.
const dots = Doto({ variable: "--font-dots", subsets: ["latin"], axes: ["ROND"] });
const slab = Bitter({ variable: "--font-slab", subsets: ["latin"] });
const sans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Outbreak Watch RS",
  description: "Previsão, alertas e histórico mês a mês de sete doenças no Rio Grande do Sul, com dados públicos de saúde.",
  // The page is already dark; this keeps the Dark Reader extension from recolouring it.
  other: { "darkreader-lock": "true" },
};

export const viewport: Viewport = { themeColor: "#1a1a1a", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={[dots, slab, sans, mono].map((f) => f.variable).join(" ")}>
      <body>{children}</body>
    </html>
  );
}
