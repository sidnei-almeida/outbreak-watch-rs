import type { Metadata } from "next";
import Link from "next/link";
import { Num } from "@/components/Glyph";
import { Icon } from "@/components/Icon";
import { isLang, speak } from "@/lib/say";

export const dynamicParams = false;
type Props = { params: Promise<{ lang: string }> };
const sayOf = async ({ params }: Props) => { const { lang } = await params; return speak(isLang(lang) ? lang : "en"); };

export async function generateMetadata(props: Props): Promise<Metadata> { return { title: (await sayOf(props)).t("Página não encontrada", "Page not found") }; }

/** Any address that is not the one of the panel ends here: the proxy sends it, with the status that it deserves. */
export default async function Lost(props: Props) {
  const { t } = await sayOf(props);
  return (
    <main className="lost">
      <Num>404</Num>
      <h1>{t("Esta página não existe", "This page does not exist")}</h1>
      <p>{t("O endereço pode ter mudado ou estar incompleto.", "The address may have changed, or part of it may be missing.")}</p>
      <Link href="/" className="go"><Icon name="left" />{t("Ir para o painel", "Go to the dashboard")}</Link>
    </main>
  );
}
