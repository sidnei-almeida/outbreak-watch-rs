import type { Metadata } from "next";
import Link from "next/link";
import { Num } from "@/components/Glyph";
import { Icon } from "@/components/Icon";

export const metadata: Metadata = { title: "Página não encontrada" };

export default function NotFound() {
  return (
    <main className="lost">
      <Num>404</Num>
      <h1>Esta página não existe</h1>
      <p>O endereço pode ter mudado ou estar incompleto.</p>
      <Link href="/" className="go"><Icon name="left" />Ir para o painel</Link>
    </main>
  );
}
