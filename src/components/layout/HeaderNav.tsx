"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const HEADER_LINKS = [
  { href: "/evenements", label: "Événements" },
  { href: "/actualites", label: "Actualités" },
];

export function HeaderNav() {
  const pathname = usePathname() ?? "";

  return (
    <nav aria-label="Navigation principale" className="justify-self-center">
      <ul className="flex items-center gap-1">
        {HEADER_LINKS.map((l) => {
          const active = pathname === l.href || pathname.startsWith(`${l.href}/`);
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={`block rounded-full px-3 py-2 text-[14px] font-semibold transition-colors md:px-4 md:text-[15px] ${
                  active ? "bg-mist text-ink" : "text-slate-500 hover:bg-page hover:text-ink"
                }`}
              >
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
