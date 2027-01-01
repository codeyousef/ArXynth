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
  title: "Research Combiner — Cross-Paper 3D Generation Synthesis & Watch",
  description:
    "Targeted 3D generation paper search, deterministic mechanism-to-limitation cross-paper combination synthesis with adversarial novelty vetting, and continuous new-paper watch alerts.",
  openGraph: {
    title: "Research Combiner — Cross-Paper 3D Generation Synthesis & Watch",
    description:
      "Targeted 3D generation paper search, deterministic mechanism-to-limitation cross-paper combination synthesis with adversarial novelty vetting, and continuous new-paper watch alerts.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Research Combiner",
    description:
      "Idea to targeted 3D paper search to cross-paper combinations authors missed to continuous new-paper watch.",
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
