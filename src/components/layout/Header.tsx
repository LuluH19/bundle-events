import Link from "next/link";
import { AccountMenu } from "./AccountMenu";
import { HeaderNav } from "./HeaderNav";

export function Header() {
  return (
    <header className="sticky top-0 z-40 grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-line bg-white/90 px-4 py-2 backdrop-blur-xl md:gap-4 md:px-8">
      <Link href="/" aria-label="Accueil Bundle Events" className="shrink-0 justify-self-start">
        {/* eslint-disable-next-line @next/next/no-img-element -- static vector logo; avoids loading next/image client runtime */}
        <img src="/favicon/favicon.svg" alt="Bundle Events" width={73} height={56} className="h-14 w-auto" />
      </Link>
      <HeaderNav />
      <div className="justify-self-end">
        <AccountMenu />
      </div>
    </header>
  );
}
