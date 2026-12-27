import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Siaga P2C — Pertemuan Sungai Cileungsi–Cikeas",
  description:
    "Pantau TMA Sungai Cileungsi, Cikeas, P2C & Bendung Bekasi dari laporan KP2C (@kp2c_info) dengan peta banjir warga dan notifikasi Siaga.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Siaga P2C",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#EEF3FA",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="antialiased min-h-screen text-[#171A21] font-sans selection:bg-[#D9CEF9]/60">
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  );
}
