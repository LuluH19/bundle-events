import Link from "next/link";
import { ManageCookiesButton } from "@/src/components/CookieBanner";

const BOTTOM_SPACE = {
  none: "pb-24",
  mobile: "pb-40 lg:pb-24",
  always: "pb-28",
} as const;

const LINKS = [
  { href: "/", label: "Organiser un voyage" },
  { href: "/evenements", label: "Événements" },
  { href: "/actualites", label: "Actualités" },
  { href: "/confidentialite", label: "Confidentialité" },
  { href: "/cookies", label: "Cookies" },
];

export function Footer({ bottomSpace = "none" }: { bottomSpace?: keyof typeof BOTTOM_SPACE }) {
  return (
    <footer className={`border-t border-line pt-8 ${BOTTOM_SPACE[bottomSpace]}`}>
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 text-[13px] text-slate-500 sm:flex-row md:px-8">
        <span>© 2026 Bundle Events · projet étudiant</span>
        <nav aria-label="Pied de page" className="flex flex-wrap items-center justify-center gap-x-4">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} prefetch={false} className="py-1.5 font-semibold text-ink hover:text-billet">
              {l.label}
            </Link>
          ))}
          <ManageCookiesButton className="py-1.5 font-semibold text-ink hover:text-billet" />
        </nav>
      </div>
    </footer>
  );
}
