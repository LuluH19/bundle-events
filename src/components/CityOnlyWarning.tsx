"use client";

import { Sheet } from "@/src/components/Sheet";
import { Button, IconPin } from "@/src/components/ui";

interface CityOnlyWarningProps {
  open: boolean;
  departure: string | null;
  venue: string | null;
  onCancel: () => void;
  onContinue: () => void;
}

export function CityOnlyWarning({ open, departure, venue, onCancel, onContinue }: CityOnlyWarningProps) {
  const rows = [
    departure && { label: "Départ", value: departure },
    venue && { label: "Événement", value: venue },
  ].filter((r): r is { label: string; value: string } => !!r);
  const several = rows.length > 1;

  return (
    <Sheet open={open} title="Il manque l'adresse exacte" onClose={onCancel} variant="modal">
      <p className="text-[15px] leading-relaxed text-slate-500">
        {several ? "Tu as indiqué seulement des villes." : "Tu as indiqué seulement une ville."} On partira du centre-ville, donc ton trajet
        risque de manquer de précision.
      </p>
      <ul className="mt-4 grid gap-2">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-3 rounded-xl bg-page px-3 py-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-ink ring-1 ring-line">
              <IconPin size={16} />
            </span>
            <span className="min-w-0">
              <span className="block text-[12px] font-semibold text-slate-500">{r.label}</span>
              <span className="block truncate text-[15px] font-semibold text-ink">{r.value}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-6 grid gap-2">
        <Button kind="dark" onClick={onCancel} className="w-full">
          Renseigner l&apos;adresse exacte
        </Button>
        <Button kind="ghost" onClick={onContinue} className="w-full">
          {several ? "Poursuivre avec ces villes" : "Poursuivre avec cette ville"}
        </Button>
      </div>
    </Sheet>
  );
}
