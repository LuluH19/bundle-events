import Link from "next/link";
import { IconArrow } from "@/src/components/ui";

export function LinkExpired({ retry, label }: { retry: string; label: string }) {
  return (
    <Link
      href={retry}
      className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-nuit px-5 text-[15px] font-bold text-white transition-colors hover:bg-ink"
    >
      {label} <IconArrow size={16} />
    </Link>
  );
}
