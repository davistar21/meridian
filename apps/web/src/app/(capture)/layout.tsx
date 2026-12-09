import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

/**
 * The observer app. Deliberately plain metadata: if someone sees the tab or
 * the installed icon, it reads as a notes app, not an election tool.
 * Geist only (no Playfair), phone-first, one column.
 */
export const metadata: Metadata = {
  title: "Notes",
  description: "Notes",
  applicationName: "Notes",
  manifest: "/capture.webmanifest",
  icons: { icon: "/capture-icons/icon-192.png", apple: "/capture-icons/icon-192.png" },
  appleWebApp: { capable: true, title: "Notes", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#f6f7f9",
  viewportFit: "cover",
};

export default function CaptureLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pt-[max(env(safe-area-inset-top),1.5rem)] pb-[max(env(safe-area-inset-bottom),1.5rem)]">
      {children}
    </div>
  );
}
