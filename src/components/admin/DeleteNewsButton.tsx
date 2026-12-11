"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { removeNews } from "@/src/services/admin-news";

export function DeleteNewsButton({ slug, title }: { slug: string; title: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const onClick = async () => {
    if (!window.confirm(`Supprimer « ${title} » ? L'article disparaîtra du site.`)) return;
    setBusy(true);
    try {
      await removeNews(slug);
      router.refresh();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "La suppression a échoué.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" onClick={onClick} disabled={busy} className="text-[14px] font-semibold text-ember-ink underline hover:text-billet disabled:opacity-40">
      {busy ? "Suppression…" : "Supprimer"}
    </button>
  );
}
