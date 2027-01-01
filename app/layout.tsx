import type { Metadata } from "next";
import { Plus_Jakarta_Sans, DM_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-display",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-sans",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "ArXynth — Cross-Paper & Cross-Domain AI Research Combiner",
  description:
    "Turn any AI research idea into targeted multi-source paper search, vetted cross-paper and cross-domain combinations authors missed, and continuous new-paper watch alerts.",
  openGraph: {
    title: "ArXynth — Cross-Paper & Cross-Domain AI Research Combiner",
    description:
      "Targeted AI paper search across 12 domains, mechanism-to-limitation cross-domain pairing with adversarial novelty vetting, and continuous new-paper watch alerts.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "ArXynth",
    description:
      "Idea to targeted AI paper search to cross-domain combinations authors missed to continuous new-paper watch.",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${dmSans.variable} ${ibmPlexMono.variable} dark`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#07090F] text-slate-100 font-sans antialiased selection:bg-[#B91C1C]/40 selection:text-white"
      >
        {children}
      </body>
    </html>
  );
}
