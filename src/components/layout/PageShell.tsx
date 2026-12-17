import Link from "next/link";
import type { ReactNode } from "react";
import { Header } from "@/src/components/layout/Header";
import { Footer } from "@/src/components/layout/Footer";
import { IconChevron } from "@/src/components/ui";

interface Crumb {
  href?: string;
  label: string;
}

export function PageShell({ crumbs, children }: { crumbs: Crumb[]; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-page">
      <Header />
      <main className="flex-1">
        <nav aria-label="Fil d'Ariane" className="mx-auto max-w-6xl px-4 pt-6 md:px-8">
          <ol className="flex items-center gap-1 text-[13px] text-slate-500">
            {crumbs.map((c, i) => (
              <li key={c.label} className={`flex items-center gap-1 ${c.href ? "shrink-0" : "min-w-0"}`}>
                {i > 0 && <IconChevron size={12} className="shrink-0" />}
                {c.href ? (
                  <Link href={c.href} className="py-1 font-semibold text-ink hover:text-billet">
                    {c.label}
                  </Link>
                ) : (
                  <span aria-current="page" className="truncate">
                    {c.label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
        {children}
      </main>
      <Footer />
    </div>
  );
}
