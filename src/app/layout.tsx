import type { Metadata } from "next";
import { Geist, JetBrains_Mono, Newsreader } from "next/font/google";
import Script from "next/script";
import "./globals.css";

const displayFont = Newsreader({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "600"],
  style: ["normal"],
});

const bodyFont = Geist({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const monoFont = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

const description =
  "William Makino — Applied AI, data analytics, and economics portfolio featuring machine learning systems, quantitative analysis, and production software.";

export const metadata: Metadata = {
  metadataBase: new URL("https://wmakino.com"),
  title: "William Makino",
  description,
  alternates: { canonical: "/" },
  openGraph: { title: "William Makino", description, url: "/", siteName: "William Makino", type: "website" },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${displayFont.variable} ${bodyFont.variable} ${monoFont.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[var(--color-paper)] text-[var(--color-ink)]">
        {children}
      </body>
      <Script
        src="https://analytics.wmakino.com/script.js"
        data-website-id="e927e61c-2364-4248-bf5e-65f46eac6318"
        data-domains="wmakino.com"
      />
    </html>
  );
}
