"use client";

import { Num } from "@/components/Glyph";
import { Icon } from "@/components/Icon";

export default function Failed({ reset }: { reset: () => void }) {
  return (
    <main className="lost">
      <Num>500</Num>
      <h1>O painel não abriu</h1>
      <p>Algo falhou ao montar a tela. Os dados continuam guardados.</p>
      <button type="button" className="go" onClick={reset}><Icon name="back" />Tentar de novo</button>
    </main>
  );
}
