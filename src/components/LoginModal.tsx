"use client";

import { useState } from "react";
import Link from "next/link";
import posthog from "posthog-js";
import { Sheet } from "@/src/components/Sheet";
import { Button, IconCheck } from "@/src/components/ui";
import { requestLoginLink } from "@/src/services/account";

type Status = "idle" | "sending" | "sent" | "error";

export function LoginModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");

  const close = () => {
    onClose();
    if (status === "sent") {
      setStatus("idle");
      setEmail("");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("sending");
    setError("");
    try {
      await requestLoginLink(email.trim().toLowerCase());
      posthog.capture("login_link_requested");
      setStatus("sent");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
      setStatus("error");
    }
  };

  return (
    <Sheet open={open} title="Retrouve tous tes voyages" onClose={close} variant="modal">
      <p className="text-[15px] leading-relaxed text-slate-500">
        Connecte-toi ou crée ton compte avec ton e-mail. Pas de mot de passe : on t&apos;envoie un lien, tu cliques, c&apos;est fait.
      </p>

      {status === "sent" ? (
        <div className="mt-6 flex items-start gap-3 rounded-xl bg-billet-soft p-4" role="status">
          <IconCheck size={18} className="mt-0.5 shrink-0 text-ember-ink" />
          <p className="text-[14px] text-ember-ink">
            C&apos;est envoyé à <strong>{email}</strong>. Ouvre l&apos;e-mail de Bundle Events et clique sur le lien. Pense à regarder tes spams.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-3">
          <label className="flex flex-col gap-2">
            <span className="eyebrow text-slate-500">Adresse e-mail</span>
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="toi@exemple.com"
              className="rounded-xl border border-line bg-white px-4 py-3.5 text-[15px] text-ink transition-colors focus:border-billet"
            />
          </label>

          {status === "error" && (
            <p role="alert" className="text-[13px] font-medium text-ember-ink">
              {error}
            </p>
          )}

          <Button type="submit" kind="primary" disabled={status === "sending"} className="w-full">
            {status === "sending" ? "Envoi en cours…" : "Recevoir mon lien"}
          </Button>
          <p className="text-[12px] leading-relaxed text-slate-500">
            On utilise ton e-mail uniquement pour ton compte et tes voyages.{" "}
            <Link href="/confidentialite" className="font-semibold text-ink underline hover:text-billet">
              Politique de confidentialité
            </Link>
          </p>
        </form>
      )}
    </Sheet>
  );
}
