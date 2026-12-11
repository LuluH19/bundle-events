import type { Metadata } from "next";
import { Header } from "@/src/components/layout/Header";
import { Footer } from "@/src/components/layout/Footer";
import { AccountView } from "@/src/components/auth/AccountView";
import { NOINDEX_ROBOTS } from "@/src/utils/seo";

export const metadata: Metadata = {
  title: "Mon compte",
  robots: NOINDEX_ROBOTS,
};

export default function AccountPage() {
  return (
    <div className="flex min-h-screen flex-col bg-page">
      <Header />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 md:px-8 md:py-14">
        <h1 className="font-display text-[34px] font-extrabold leading-tight text-ink md:text-[44px]">Mon compte</h1>
        <p className="mt-2 text-[15px] text-slate-500">Ton pseudo, ton adresse de domicile et ton mot de passe.</p>
        <div className="mt-8">
          <AccountView />
        </div>
      </main>
      <Footer />
    </div>
  );
}
