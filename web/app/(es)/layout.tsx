import type { Metadata } from "next";
import { Providers } from "../providers";
import { RaizHtml, VIEWPORT } from "../raiz";
import { t } from "@/lib/i18n";

export const metadata: Metadata = {
  title: t("seo.sitio", {}, "es"),
  description: t("seo.pagina.descripcion", {}, "es"),
};

export const viewport = VIEWPORT;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <RaizHtml lang="es">
      <Providers>{children}</Providers>
    </RaizHtml>
  );
}
