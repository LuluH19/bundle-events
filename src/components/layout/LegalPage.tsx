import Link from "next/link";
import type { ReactNode } from "react";
import { Header } from "@/src/components/layout/Header";
import { Footer } from "@/src/components/layout/Footer";
import { legalConfig } from "@/src/config";

export function LegalPage({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-page">
      <Header />
      <main className="flex-1">
        <article className="mx-auto max-w-3xl px-4 pb-16 pt-10 md:px-8">
          <p className="text-[13px] text-slate-500">Mis à jour le {new Date(`${legalConfig.updatedAt}T12:00:00Z`).toLocaleDateString("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" })}</p>
          <h1 className="mt-2 font-display text-[34px] font-extrabold leading-tight text-ink md:text-[44px]">{title}</h1>
          <p className="mt-4 text-[17px] leading-relaxed text-slate-600">{lead}</p>
          <div className="mt-8">{children}</div>
          <p className="mt-12 border-t border-line pt-6 text-[14px] text-slate-500">
            Une question ? Écris-nous à{" "}
            <a href={`mailto:${legalConfig.contactEmail}`} className="font-semibold text-ink underline hover:text-billet">
              {legalConfig.contactEmail}
            </a>
            . <Link href="/" className="font-semibold text-ink underline hover:text-billet">Retour à l&apos;accueil</Link>
          </p>
        </article>
      </main>
      <Footer />
    </div>
  );
}

export function H2({ children }: { children: ReactNode }) {
  return <h2 className="mt-10 font-display text-[22px] font-extrabold leading-snug text-ink">{children}</h2>;
}

export function P({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-[16px] leading-relaxed text-ink">{children}</p>;
}

export function UL({ items }: { items: ReactNode[] }) {
  return (
    <ul className="mt-3 grid list-disc gap-2 pl-5 text-[16px] leading-relaxed text-ink marker:text-billet">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}
