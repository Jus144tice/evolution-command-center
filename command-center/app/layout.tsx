import "./globals.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import ExperimentProvider from "@/components/ExperimentProvider";
import TopNav from "@/components/TopNav";
import Sidebar from "@/components/Sidebar";
import OrganismDrawer from "@/components/OrganismDrawer";
import GlobalBanner from "@/components/GlobalBanner";

export const metadata: Metadata = {
  title: "Evolution Command Center",
  description: "Local command center for the self-replicating process simulator",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ExperimentProvider>
          <div className="flex h-screen flex-col">
            <header className="flex items-center justify-between gap-4 border-b border-neutral-800 bg-neutral-950 px-4 py-2">
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold tracking-tight text-emerald-400">⌬ Evolution</span>
                <span className="hidden text-xs text-neutral-600 sm:inline">Command Center</span>
              </div>
              <TopNav />
            </header>
            <div className="flex flex-1 overflow-hidden">
              <Sidebar />
              <main className="flex-1 overflow-auto p-6">{children}</main>
            </div>
          </div>
          <OrganismDrawer />
          <GlobalBanner />
        </ExperimentProvider>
      </body>
    </html>
  );
}
