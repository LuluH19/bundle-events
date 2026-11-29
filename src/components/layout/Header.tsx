import Image from "next/image";
import Link from "next/link";
import { AccountMenu } from "./AccountMenu";
import { HeaderNav } from "./HeaderNav";

export function Header() {
  return (
    <header className="sticky top-0 z-40 grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-line bg-white/90 px-4 py-2 backdrop-blur-xl md:gap-4 md:px-8">
      <Link href="/" aria-label="Accueil Bundle Events" className="shrink-0 justify-self-start">
        <Image src="/favicon/favicon.svg" alt="Bundle Events" width={73} height={56} priority unoptimized style={{ width: "auto", height: 56 }} />
      </Link>
      <HeaderNav />
      <div className="justify-self-end">
        <AccountMenu />
      </div>
    </header>
  );
}
