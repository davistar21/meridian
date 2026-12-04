import { Geist, Geist_Mono, Playfair_Display } from "next/font/google";

/**
 * Fonts are downloaded at build time and served from our own domain, so
 * observers' phones never contact Google. `latin-ext` covers the dot-below
 * and tone-marked letters used in Yorùbá and Igbo.
 */
export const geist = Geist({
  subsets: ["latin", "latin-ext"],
  variable: "--font-geist",
  display: "swap",
});

export const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
});

/** Desktop headlines only (situation room, certificate). Never in the observer app. */
export const playfair = Playfair_Display({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-playfair",
  display: "swap",
});
