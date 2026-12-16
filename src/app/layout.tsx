import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Quarry | Database Schema Visualizer & Slow-Query Simulator",
  description:
    "Interactive database schema visualizer and deterministic slow-query stress-test simulator for PostgreSQL and Prisma.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} dark scroll-smooth`}
    >
      <body className="min-h-screen overflow-x-hidden bg-[#050505] text-[#FAFAFA] font-sans antialiased selection:bg-[#6366F1]/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
