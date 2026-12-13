import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Andinex — Plataforma B2B de Abastecimiento", template: "%s · Andinex" },
  description:
    "Plataforma B2B de comercio mayorista, abastecimiento e importaciones: catálogo por volumen, cotizaciones, contenedores comerciales y seguimiento logístico.",
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
