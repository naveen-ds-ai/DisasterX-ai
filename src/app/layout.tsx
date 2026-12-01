import type { Metadata } from "next";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { AuthProvider } from "@/components/auth/AuthContext";
import { StarfieldCanvas } from "@/components/layout/StarfieldCanvas";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";

export const metadata: Metadata = {
  title: "DisasterX AI — Agentic Orbital & UAV Disaster Assessment",
  description:
    "Multi-agent AI-powered disaster assessment and human-approved emergency response platform using satellite, UAV, computer vision, and geospatial intelligence.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-cosmos-950 text-slate-100 antialiased selection:bg-cyan-500/30 selection:text-cyan-100">
        <AuthProvider>
          <StarfieldCanvas />
          <div className="relative z-10 flex min-h-screen flex-col cosmic-grid-bg">
            <Navbar />
            <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-8">
              {children}
            </main>
            <Footer />
          </div>
        </AuthProvider>
      </body>
    </html>
  );
}
