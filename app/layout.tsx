import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

// Self-hosted at build time by next/font, so the CSP can keep font-src 'self'.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "Medición de Product Ads · demo no oficial con datos sintéticos",
  description:
    "Demo de producto de datos: ROAS, ACoS, TACoS y ACoS de equilibrio por campaña, SKU y categoría para Product Ads. Datos sintéticos. No es un producto de Mercado Libre.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-AR" className={inter.variable}>
      <body className="font-sans">{children}</body>
    </html>
  );
}
