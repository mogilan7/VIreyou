import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import CookieBanner from "@/components/layout/CookieBanner";
import AnalyticsTracker from "@/components/layout/AnalyticsTracker";
import { Analytics } from "@vercel/analytics/next";
import { TelegramMiniAppAutoLogin } from "@/components/auth/TelegramMiniAppAutoLogin";
import { ToolsNavProvider } from "@/components/free-tools/ToolsNavContext";
import { isToolsNavVisible } from "@/lib/free-tools/catalog";

export const maxDuration = 60;

export const metadata: Metadata = {
  title: "VIReYou — Longevity Portal",
  description: "Science-backed holistic wellness and longevity specialist.",
  openGraph: {
    title: "VIReYou — Longevity Portal",
    description: "Science-backed holistic wellness and longevity specialist. Discover your biological age and optimize your vitality.",
    url: "https://vireyou.com",
    siteName: "VIReYou",
    images: [
      {
        url: "https://vireyou.com/og-image.png",
        width: 1200,
        height: 630,
        alt: "VIReYou — Longevity Portal",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "VIReYou — Longevity Portal",
    description: "Science-backed holistic wellness and longevity specialist.",
    images: ["https://vireyou.com/og-image.png"],
  },
};

export default async function RootLayout({
  children,
  params
}: Readonly<{
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  const { locale } = await params;
  const messages = await getMessages();
  const showToolsNav = isToolsNavVisible();

  return (
    <html lang={locale}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@100..900&family=Playfair+Display:ital,wght@0,400..900;1,400..900&display=swap" rel="stylesheet" />
        <Script 
          src="https://telegram.org/js/telegram-web-app.js" 
          strategy="beforeInteractive" 
        />
      </head>
      <body className="antialiased relative">
        <NextIntlClientProvider messages={messages}>
          <TelegramMiniAppAutoLogin locale={locale} />
          <ToolsNavProvider visible={showToolsNav}>
            <main className="min-h-screen w-full overflow-x-clip">
              {children}
            </main>
          </ToolsNavProvider>
          <CookieBanner />
          <AnalyticsTracker />
        </NextIntlClientProvider>
        <Analytics />
      </body>
    </html>
  );
}
