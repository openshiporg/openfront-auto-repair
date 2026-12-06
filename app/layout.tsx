import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Fonts ship with the app (latin, variable weight, SIL OFL): builds no longer fetch Google Fonts, which failed some Railway builds.
const geistSans = localFont({ src: "./fonts/geist.woff2", weight: "100 900", variable: "--font-geist-sans" });
const geistMono = localFont({ src: "./fonts/geist-mono.woff2", weight: "100 900", variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: "Openfront Auto Repair",
  description: "The open-source alternative to Tekmetric: shop management for independent auto repair shops.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The font variables sit on <html> because Tailwind's base font-family is applied there; on <body> they resolved to nothing and the dashboard fell back to the system font.
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        <link href="/favicon.svg" rel="icon" />
      </head>
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
