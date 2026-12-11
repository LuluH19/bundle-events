import Image from "next/image";
import type { NewsImage } from "@/src/types";

interface Props {
  image: NewsImage;
  sizes: string;
  /** The cover is the largest element above the fold: load it first. */
  eager?: boolean;
  className?: string;
}

export function NewsFigure({ image, sizes, eager = false, className = "" }: Props) {
  const hasText = Boolean(image.caption || image.credit);
  return (
    <figure className={className}>
      <Image
        src={image.src}
        alt={image.alt}
        width={image.width}
        height={image.height}
        sizes={sizes}
        {...(eager ? { loading: "eager" as const, fetchPriority: "high" as const } : {})}
        className="h-auto w-full rounded-2xl bg-mist object-cover"
      />
      {hasText && (
        <figcaption className="mt-2 text-[13px] leading-relaxed text-slate-500">
          {image.caption}
          {image.caption && image.credit && " · "}
          {image.credit && <span>Photo : {image.credit}</span>}
        </figcaption>
      )}
    </figure>
  );
}
