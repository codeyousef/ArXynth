import type { Metadata } from "next";
import "./globals.css";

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
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#07090F] text-slate-100 font-sans antialiased selection:bg-[#B91C1C]/40 selection:text-white"
      >
        {children}
      </body>
    </html>
  );
}
