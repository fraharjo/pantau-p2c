import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pantau P2C — Early Warning Banjir Cileungsi & Cikeas",
  description:
    "Pantau TMA Sungai Cileungsi, Cikeas, P2C & Bendung Bekasi dari laporan KP2C (@kp2c_info) dengan grafik dampak dan notifikasi Siaga.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#0f172a",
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
      <body className="antialiased min-h-screen bg-[#0b1220] text-slate-100">
        {children}
      </body>
    </html>
  );
}
