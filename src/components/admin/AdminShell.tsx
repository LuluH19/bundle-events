import Link from "next/link";
import type { ReactNode } from "react";
import { Header } from "@/src/components/layout/Header";
import { Footer } from "@/src/components/layout/Footer";
import { adminConfig } from "@/src/config/admin";

export function AdminShell({ title, lead, back, children }: { title: string; lead?: string; back?: boolean; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-page">
      <Header />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 md:px-8 md:py-14">
        <span className="eyebrow text-billet">Administration</span>
        {back && (
          <Link href={adminConfig.newsPath} className="ml-3 text-[13px] font-semibold text-ink underline hover:text-billet">
            Toutes les actualités
          </Link>
        )}
        <h1 className="mt-2 font-display text-[34px] font-extrabold leading-tight text-ink md:text-[44px]">{title}</h1>
        {lead && <p className="mt-2 text-[15px] text-slate-500">{lead}</p>}
        <div className="mt-8">{children}</div>
      </main>
      <Footer />
    </div>
  );
}
