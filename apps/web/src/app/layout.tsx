import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { CspNonce } from "@/components/shell/CspNonce";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { geist, geistMono } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Meridian",
  description: "Evidence you can trust, from someone no one can find.",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
  // The observer app (/capture) sets its own plain Notes icons over these.
  icons: {
    icon: [
      { url: "/meridian-icon.svg", type: "image/svg+xml" },
      { url: "/meridian-icon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/meridian-apple-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Render every page per request so it gets this request's CSP nonce.
  await connection();
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" className={cn(geist.variable, geistMono.variable)}>
      <body className="min-h-dvh font-sans antialiased">
        <CspNonce nonce={nonce} />
        <TooltipProvider>{children}</TooltipProvider>
      </body>
    </html>
  );
}
