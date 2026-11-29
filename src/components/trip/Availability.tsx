import type { Availability } from "@/src/utils/availability";
import { IconCheck, IconInfo } from "@/src/components/ui";

const AVAILABLE_LABEL = {
  hotel: "Chambre disponible à tes dates",
  transport: "Places disponibles à cette date",
};

export function AvailabilityNote({
  state,
  kind,
  partner,
  className = "",
}: {
  state: Availability;
  kind: keyof typeof AVAILABLE_LABEL;
  partner?: string;
  className?: string;
}) {
  if (state === "none") return null;
  if (state === "available") {
    return (
      <p className={`flex items-center gap-1 text-[12px] font-semibold text-ok ${className}`}>
        <IconCheck size={13} className="shrink-0" />
        {AVAILABLE_LABEL[kind]}
      </p>
    );
  }
  return (
    <p className={`flex items-center gap-1 text-[12px] text-slate-500 ${className}`}>
      <IconInfo size={13} className="shrink-0" />
      {partner ? `Disponibilité à confirmer sur ${partner}` : "Disponibilité à confirmer au moment de réserver"}
    </p>
  );
}
