import { IconShare } from "@/src/components/ui";

export function ShareTripButton({ onShare, className = "" }: { onShare: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onShare}
      className={`inline-flex w-fit shrink-0 items-center gap-2 rounded-full bg-nuit px-4 py-2.5 text-[14px] font-bold text-white transition-colors hover:bg-navy-700 ${className}`}
    >
      <IconShare size={16} /> Partager mon voyage
    </button>
  );
}
