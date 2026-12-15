"use client";

import type { PriceQuote, RouteOption } from "@/src/types";
import { priceAmountLabel, priceCaption } from "@/src/utils/price-label";

interface PriceTagProps {
  option: RouteOption;
  loading?: boolean;
  /** Larger display used on trip / book cards. */
  size?: "sm" | "lg";
  className?: string;
  captionClassName?: string;
}

export function PriceTag({ option, loading, size = "sm", className = "", captionClassName = "" }: PriceTagProps) {
  const quote = option.quote;
  const amountClass = size === "lg" ? "font-display text-[22px] font-extrabold text-ink" : "font-display text-[20px] font-extrabold text-ink";

  if (loading && !quote) {
    return (
      <span className={`grid justify-items-end gap-1 ${className}`}>
        <span className={`${size === "lg" ? "h-7 w-20" : "h-6 w-16"} animate-pulse rounded bg-mist`} />
        <span className="h-3 w-24 animate-pulse rounded bg-mist" />
      </span>
    );
  }

  const display: PriceQuote = quote ?? { amount: option.price, source: "estimate" };

  return (
    <span className={`grid justify-items-end gap-0.5 ${className}`}>
      <span className={`whitespace-nowrap ${amountClass}`}>{priceAmountLabel(display, option.mode)}</span>
      <span className={`text-[12px] text-slate-500 ${captionClassName}`}>{priceCaption(display)}</span>
    </span>
  );
}
