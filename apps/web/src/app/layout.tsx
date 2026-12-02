import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { geist, geistMono } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Meridian",
  description: "Evidence you can trust, from someone no one can find.",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f6f7f9",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Render every page per request so it gets this request's CSP nonce.
  await connection();
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable}`}>
      <body className="min-h-dvh bg-ground font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
