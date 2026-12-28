"use client";

import { Num } from "@/components/Glyph";
import { Icon } from "@/components/Icon";
import { useSay } from "@/components/Say";

export default function Failed({ reset }: { reset: () => void }) {
  const { t } = useSay();
  return (
    <main className="lost">
      <Num>500</Num>
      <h1>{t("O painel não abriu", "The dashboard did not open")}</h1>
      <p>{t("Algo falhou ao montar a tela. Os dados continuam guardados.", "Something failed while the screen was being put together. The data is safe.")}</p>
      <button type="button" className="go" onClick={reset}><Icon name="back" />{t("Tentar de novo", "Try again")}</button>
    </main>
  );
}
