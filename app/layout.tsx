import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: "Cutroom: AI editing agents for short-form",
  description: "Drop raw footage, get a post-ready 9:16 edit.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} dark`}>
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
