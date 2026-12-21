import type { Metadata } from "next";
import { Providers } from "../../providers";
import { RaizHtml, VIEWPORT } from "../../raiz";
import { IdiomaIngles } from "@/lib/i18n/IdiomaIngles";
import { t } from "@/lib/i18n";
import "@/lib/i18n/en/registro";

export const metadata: Metadata = {
  title: t("seo.sitio", {}, "en"),
  description: t("seo.pagina.descripcion", {}, "en"),
};

export const viewport = VIEWPORT;

export default function RootLayoutIngles({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <RaizHtml lang="en">
      <IdiomaIngles>
        <Providers>{children}</Providers>
      </IdiomaIngles>
    </RaizHtml>
  );
}
