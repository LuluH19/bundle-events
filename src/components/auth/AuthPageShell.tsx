import type { ReactNode } from "react";
import { Header } from "@/src/components/layout/Header";
import { Footer } from "@/src/components/layout/Footer";

export function AuthPageShell({ title, lead, children, wide = false }: { title: string; lead?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-screen flex-col bg-page">
      <Header />
      <main className="flex flex-1 items-start justify-center px-4 py-10 md:items-center md:py-16">
        <div className={`w-full ${wide ? "max-w-2xl" : "max-w-md"} rounded-3xl bg-white p-6 ring-1 ring-line md:p-8`}>
          <h1 className="font-display text-[28px] font-extrabold leading-tight text-ink">{title}</h1>
          {lead && <p className="mt-2 text-[15px] leading-relaxed text-slate-500">{lead}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
