"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import posthog from "posthog-js";
import { saveBundleEmail } from "@/src/services/bundles";
import { useCurrentUser } from "@/src/hooks/useCurrentUser";
import { Button, IconCheck, IconClose, IconCopy, IconDownload, IconShare } from "@/src/components/ui";
import { buildBundlePdfModel } from "@/src/utils/bundle-pdf";
import type { BookedState, TripSummary } from "@/src/types";

interface SaveBundleModalProps {
  bundleId: string;
  trip: TripSummary;
  booked: BookedState;
  onClose: () => void;
}

type Status = "idle" | "sending" | "sent" | "error";

const emptySubscribe = () => () => { };

export function SaveBundleModal({ bundleId, trip, booked, onClose }: SaveBundleModalProps) {
  const user = useCurrentUser();
  const [typedEmail, setEmail] = useState<string | null>(null);
  const email = typedEmail ?? user?.email ?? "";
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const origin = useSyncExternalStore(emptySubscribe, () => window.location.origin, () => "");
  const canShare = useSyncExternalStore(
    emptySubscribe,
    () => typeof navigator !== "undefined" && typeof navigator.share === "function",
    () => false
  );
  const [copied, setCopied] = useState<"" | "ok" | "failed">("");
  const [showQr, setShowQr] = useState(false);
  const [pdfStatus, setPdfStatus] = useState<"idle" | "preparing" | "error">("idle");
  const link = origin ? `${origin}/${bundleId}/reserver` : "";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      posthog.capture("bundle_link_copied");
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied(""), 2500);
  };

  const downloadPdf = async () => {
    if (!link || pdfStatus === "preparing") return;
    setPdfStatus("preparing");
    try {
      const model = buildBundlePdfModel(trip, booked, link);
      const { downloadBundlePdf } = await import("@/src/components/pdf/BundlePdfDocument");
      await downloadBundlePdf(model);
      posthog.capture("bundle_pdf_downloaded");
      setPdfStatus("idle");
    } catch {
      setPdfStatus("error");
    }
  };

  const share = async () => {
    try {
      await navigator.share({ title: "Mon voyage Bundle Events", url: link });
      posthog.capture("bundle_shared");
    } catch {
      /* empty */
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("sending");
    setError("");
    try {
      const res = await saveBundleEmail(bundleId, email.trim());
      posthog.capture("bundle_email_saved", { email_sent: res.sent });
      if (res.failed) {
        setError("L'e-mail n'est pas parti. Vérifie l'adresse puis réessaie : ton voyage reste disponible avec le lien ci-dessus.");
        setStatus("error");
        return;
      }
      setSent(res.sent);
      setStatus("sent");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
      setStatus("error");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-dialog-title"
        className="relative w-full max-w-md rounded-[1.75rem] bg-white p-8 shadow-2xl ring-1 ring-line"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-5 top-5 text-slate-400 transition-colors hover:text-ink"
          aria-label="Fermer"
        >
          <IconClose size={20} />
        </button>

        <div className="space-y-2">
          <h2 id="share-dialog-title" className="font-display text-[26px] font-extrabold leading-tight text-ink">Partager ton voyage</h2>
          <p className="text-[14px] text-slate-500">
            Envoie ce lien à ta bande ou garde-le pour retrouver ton voyage sur n&apos;importe quel appareil.
          </p>
        </div>

        <div className="mt-5 flex items-center gap-2 rounded-xl bg-mist p-2 pl-4 ring-1 ring-line">
          <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-navy-500">
            {link || "Génération du lien…"}
          </span>
          <button
            type="button"
            onClick={copy}
            disabled={!link}
            className="flex shrink-0 items-center gap-1.5 rounded-lg bg-ink px-3 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-navy-700 disabled:opacity-40"
          >
            {copied === "ok" ? <IconCheck size={14} /> : <IconCopy size={14} />}
            {copied === "ok" ? "Copié !" : "Copier"}
          </button>
        </div>
        {copied === "failed" && (
          <p role="status" className="mt-2 text-[13px] text-slate-500">
            Copie impossible ici : sélectionne le lien et copie-le à la main.
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {canShare && (
            <button
              type="button"
              onClick={share}
              className="flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold text-ink ring-1 ring-line transition-colors hover:bg-mist"
            >
              <IconShare size={14} /> Partager
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowQr((v) => !v)}
            className="flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold text-ink ring-1 ring-line transition-colors hover:bg-mist"
          >
            {showQr ? "Masquer le QR" : "QR code"}
          </button>
          <button
            type="button"
            onClick={downloadPdf}
            disabled={!link || pdfStatus === "preparing"}
            className="flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold text-ink ring-1 ring-line transition-colors hover:bg-mist disabled:opacity-40"
          >
            <IconDownload size={14} />
            {pdfStatus === "preparing" ? "Préparation…" : "Télécharger le PDF"}
          </button>
        </div>
        {pdfStatus === "error" && (
          <p role="alert" className="mt-2 text-[13px] font-medium text-billet-600">
            Le PDF n&apos;a pas pu être généré. Réessaie dans un instant.
          </p>
        )}

        {showQr && link && (
          <div className="mt-4 flex justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=8&data=${encodeURIComponent(link)}`}
              alt="QR code du voyage"
              width={180}
              height={180}
              className="rounded-xl ring-1 ring-line"
            />
          </div>
        )}

        <div className="my-6 flex items-center gap-3 text-[12px] font-semibold uppercase tracking-widest text-slate-300">
          <span className="h-px flex-1 bg-line" /> ou par e-mail <span className="h-px flex-1 bg-line" />
        </div>

        {status === "sent" ? (
          <div className="flex items-start gap-3 rounded-xl bg-ember-soft/60 p-4">
            <IconCheck size={18} className="mt-0.5 shrink-0 text-ember-ink" />
            <p className="text-[13px] text-ember-ink">
              {sent ? (
                <>
                  Ton voyage complet est parti à <strong>{email}</strong> : trajets, hôtel, prix et liens pour réserver. Pense à vérifier tes spams.
                </>
              ) : (
                <>Ton e-mail est enregistré. En attendant, utilise le lien ci-dessus pour retrouver ton voyage.</>
              )}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <label className="flex flex-col gap-2">
              <span className="eyebrow text-slate-500">Adresse e-mail</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="toi@exemple.com"
                className="rounded-xl border border-line bg-white px-4 py-3.5 text-[15px] text-ink outline-none transition-colors focus:border-ember"
              />
            </label>

            {status === "error" && (
              <p role="alert" className="text-[13px] font-medium text-billet-600">
                {error}
              </p>
            )}

            <Button type="submit" kind="primary" disabled={status === "sending"} className="w-full">
              {status === "sending" ? "Envoi en cours…" : status === "error" ? "Réessayer l'envoi" : "Recevoir mon voyage par e-mail"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
