import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import BundleBuilder from "@/src/components/BundleBuilder";
import { HeroBackground } from "@/src/components/HeroBackground";
import { Footer } from "@/src/components/layout/Footer";
import { Header } from "@/src/components/layout/Header";
import { STEPS, type Step } from "@/src/types";
import { isUuid } from "@/src/utils/uuid";

export const metadata: Metadata = {
  title: "Ton voyage",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

const LEGACY_SEGMENTS: Record<string, string> = {
  hotels: "voyage",
  "routes-outbound": "voyage",
  "routes-return": "voyage",
  bundle: "reserver",
};

export default async function BundlePage({
  params,
}: {
  params: Promise<{ uuid: string; step?: string[] }>;
}) {
  const { uuid, step } = await params;
  if (!isUuid(uuid)) notFound();

  if (!step || step.length === 0) {
    return (
      <BundleBuilder
        uuid={uuid}
        step="home"
        header={<Header />}
        footer={<Footer bottomSpace="none" />}
        heroBackground={<HeroBackground />}
      />
    );
  }

  if (step.length !== 1) notFound();

  const legacy = LEGACY_SEGMENTS[step[0]];
  if (legacy) redirect(`/${uuid}/${legacy}`);

  const match = STEPS.find((s) => s.segment && s.segment === step[0]);
  if (!match) notFound();

  const current: Step = match.id;
  const bottomSpace = current === "trip" ? "mobile" : current === "book" ? "always" : "none";
  return (
    <BundleBuilder
      uuid={uuid}
      step={current}
      header={<Header />}
      footer={<Footer bottomSpace={bottomSpace} />}
      heroBackground={current === "home" ? <HeroBackground /> : undefined}
    />
  );
}
