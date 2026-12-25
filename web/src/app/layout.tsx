import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, IBM_Plex_Sans_Condensed } from "next/font/google";
import "./globals.css";

const sans = IBM_Plex_Sans({ variable: "--font-sans", subsets: ["latin", "latin-ext"] });
const condensed = IBM_Plex_Sans_Condensed({ variable: "--font-condensed", subsets: ["latin", "latin-ext"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: "Outbreak Watch RS",
  description: "Risco de surto de dengue nas próximas quatro semanas em cada município e região de saúde do Rio Grande do Sul.",
  // The page is already dark; this keeps the Dark Reader extension from recolouring it.
  other: { "darkreader-lock": "true" },
};

export const viewport: Viewport = { themeColor: "#0a0c0f", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${sans.variable} ${condensed.variable}`}>
      <body>{children}</body>
    </html>
  );
}
