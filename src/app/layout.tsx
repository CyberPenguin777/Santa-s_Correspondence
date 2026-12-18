import type { Metadata, Viewport } from "next";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import "@fontsource/caveat/500.css";
import "@fontsource/caveat/600.css";
import "@fontsource/caveat/700.css";
import "@fontsource/tangerine/400.css";
import "@fontsource/tangerine/700.css";
import "./globals.css";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:8080";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Servicio postal del Polo Norte",
    template: "%s : Servicio postal del Polo Norte",
  },
  description:
    "La correspondencia de Santa: escribe tu carta junto al hada navideña, envíala al escritorio iluminado por la vela y descarga tu postal de respuesta.",
  icons: {
    icon: [
      { url: "/assets/brand/favicon-feather.svg?v=3", type: "image/svg+xml" },
      { url: "/favicon.ico?v=3", sizes: "any" },
    ],
    shortcut: "/favicon.ico?v=3",
    apple: "/assets/brand/favicon-feather.svg?v=3",
  },
  openGraph: {
    title: "Servicio postal del Polo Norte : La correspondencia de Santa",
    description:
      "Escribe tu carta a Santa Claus sobre pergamino, mira su respuesta en vivo y descarga tu copia.",
    url: SITE_URL,
    type: "website",
    siteName: "Servicio postal del Polo Norte",
    locale: "es_MX",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Servicio postal del Polo Norte : La correspondencia de Santa",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Servicio postal del Polo Norte",
    description:
      "Escribe tu carta a Santa Claus y recibe una respuesta postal personalizada.",
    images: ["/opengraph-image"],
  },
};

export const viewport: Viewport = {
  themeColor: "#1A0C12",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="min-h-screen flex flex-col antialiased">{children}</body>
    </html>
  );
}
