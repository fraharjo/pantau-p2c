import type { Metadata, Viewport } from "next";
import SwRegister from "@/components/SwRegister";
import "./globals.css";

export const metadata: Metadata = {
  title: "Siaga P2C — Info Tinggi Muka Air Cileungsi & Cikeas",
  description:
    "Pantau TMA Sungai Cileungsi, Cikeas, P2C & Bendung Bekasi dari laporan KP2C (@kp2c_info) dengan grafik dampak dan notifikasi Siaga.",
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
  themeColor: "#2F6B66",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="antialiased min-h-screen bg-[#F3F6F4] text-[#14201C]">
        <SwRegister />
        {children}
      </body>
    </html>
  );
}
