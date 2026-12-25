import type { Metadata, Viewport } from "next";
import { Mona_Sans } from "next/font/google";
import "./globals.css";

// One family for everything: its width goes from condensed, in tables, to expanded, in titles.
const sans = Mona_Sans({ variable: "--font-sans", subsets: ["latin", "latin-ext"], axes: ["wdth"] });

export const metadata: Metadata = {
  title: "Outbreak Watch RS",
  description: "Previsão, alertas e histórico mês a mês de sete doenças no Rio Grande do Sul, com dados públicos de saúde.",
  // The page is already dark; this keeps the Dark Reader extension from recolouring it.
  other: { "darkreader-lock": "true" },
};

export const viewport: Viewport = { themeColor: "#0b0b0c", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={sans.variable}>
      <body>{children}</body>
    </html>
  );
}
