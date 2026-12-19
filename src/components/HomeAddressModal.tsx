"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { captureEvent } from "@/src/lib/consent";
import type { HomeAddress } from "@/src/types";
import { Sheet } from "@/src/components/Sheet";
import { Button, IconHome, IconPin } from "@/src/components/ui";
import { searchLocation } from "@/src/services/geocoding";
import { deleteHomeAddress, saveHomeAddress } from "@/src/services/account";
import { setSessionHome } from "@/src/hooks/useCurrentUser";

const MIN_CHARS = 3;

interface HomeAddressModalProps {
  open: boolean;
  current: HomeAddress | null;
  onClose: () => void;
}

export function HomeAddressModal({ open, current, onClose }: HomeAddressModalProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<HomeAddress[]>([]);
  const [searching, setSearching] = useState(false);
  const [choice, setChoice] = useState<HomeAddress | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const q = query.trim();
    if (choice || q.length < MIN_CHARS) return;
    let live = true;
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const found = await searchLocation(q);
        if (live) {
          setResults(
            found.slice(0, 5).map((r) => ({ label: r.displayName.split(",")[0].trim() || r.address, address: r.address || r.displayName, coords: r.coords })),
          );
        }
      } catch {
        if (live) setResults([]);
      } finally {
        if (live) setSearching(false);
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query, choice]);

  const reset = () => {
    setQuery("");
    setResults([]);
    setChoice(null);
    setError("");
  };

  const close = () => {
    reset();
    onClose();
  };

  const run = async (action: () => Promise<HomeAddress | null>, event: string) => {
    setBusy(true);
    setError("");
    try {
      const home = await action();
      setSessionHome(home);
      captureEvent(event);
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setBusy(false);
    }
  };

  const showList = !choice && query.trim().length >= MIN_CHARS && (searching || results.length > 0);

  return (
    <Sheet open={open} title="Mon adresse de domicile" onClose={close} variant="modal">
      <p className="text-[15px] leading-relaxed text-slate-500">
        Elle remplit ton point de départ à chaque nouvelle recherche. Tu peux toujours en choisir un autre.
      </p>

      {current && (
        <div className="ph-no-capture mt-5 flex items-center gap-3 rounded-xl bg-page px-3 py-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ink text-white">
            <IconHome size={18} />
          </span>
          <span className="min-w-0">
            <span className="block text-[12px] font-semibold text-slate-500">Adresse enregistrée</span>
            <span className="block truncate text-[15px] font-semibold text-ink">{current.label}</span>
            <span className="block truncate text-[12px] text-slate-500">{current.address}</span>
          </span>
        </div>
      )}

      <div className="mt-5 flex flex-col gap-2">
        <label htmlFor="home-address" className="eyebrow text-slate-500">
          {current ? "Nouvelle adresse" : "Ton adresse"}
        </label>
        {choice ? (
          <div className="ph-no-capture flex items-center gap-3 rounded-xl border border-ink bg-white px-4 py-3">
            <IconPin size={16} className="shrink-0 text-billet" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold text-ink">{choice.label}</span>
              <span className="block truncate text-[12px] text-slate-500">{choice.address}</span>
            </span>
            <button type="button" onClick={reset} className="text-[13px] font-semibold text-ink underline hover:text-billet">
              Modifier
            </button>
          </div>
        ) : (
          <input
            id="home-address"
            value={query}
            autoComplete="street-address"
            role="combobox"
            aria-expanded={showList}
            aria-controls="home-address-list"
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Numéro, rue, ville"
            className="rounded-xl border border-line bg-white px-4 py-3.5 text-[16px] text-ink md:text-[15px] transition-colors focus:border-billet"
          />
        )}
        {showList && (
          <ul id="home-address-list" role="listbox" aria-busy={searching} className="ph-no-capture grid gap-1 rounded-xl bg-white p-1.5 ring-1 ring-line">
            {searching && results.length === 0 && (
              <li role="presentation" className="px-3 py-2 text-[13px] text-slate-500">
                Recherche…
              </li>
            )}
            {results.map((r) => (
              <li key={`${r.coords.lat},${r.coords.lng}`} role="option" aria-selected={false}>
                <button
                  type="button"
                  onClick={() => setChoice(r)}
                  className="flex w-full items-start gap-2 rounded-lg px-3 py-2.5 text-left text-[14px] hover:bg-page"
                >
                  <IconPin size={14} className="mt-0.5 shrink-0 text-billet" />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-ink">{r.label}</span>
                    <span className="block truncate text-[12px] text-slate-500">{r.address}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 text-[13px] font-medium text-ember-ink">
          {error}
        </p>
      )}

      <div className="mt-6 grid gap-2">
        <Button kind="dark" disabled={!choice || busy} onClick={() => choice && run(() => saveHomeAddress(choice), "home_address_saved")} className="w-full">
          {busy ? "Enregistrement…" : "Enregistrer cette adresse"}
        </Button>
        {current && (
          <Button kind="ghost" disabled={busy} onClick={() => run(deleteHomeAddress, "home_address_deleted")} className="w-full">
            Supprimer mon adresse
          </Button>
        )}
      </div>
      <p className="mt-4 text-[12px] leading-relaxed text-slate-500">
        Elle reste liée à ton compte et ne sert qu&apos;à remplir ton départ.{" "}
        <Link href="/confidentialite" className="font-semibold text-ink underline hover:text-billet">
          Politique de confidentialité
        </Link>
      </p>
    </Sheet>
  );
}
