import type { PriceQuote } from "@/src/types";
import { legCost } from "@/src/utils/format";

export function priceAmountLabel(quote: PriceQuote, mode?: string): string {
  if (quote.source !== "live" && quote.max != null && quote.max > quote.amount) {
    return `de ${quote.amount} à ${quote.max} €`;
  }
  if (quote.source === "estimate") return mode === "car" && quote.amount < 1 ? legCost(quote.amount, mode) : `≈ ${quote.amount} €`;
  return `${quote.amount} €`;
}

export function priceCaption(quote: PriceQuote): string {
  if (quote.source === "live") {
    if (quote.provider?.includes(" + ")) return `Prix du jour (${quote.provider})`;
    if (quote.provider === "Trainline") return "Prix Trainline du jour";
    if (quote.provider === "FlixBus") return "Prix FlixBus du jour";
    if (quote.provider === "Aviasales" || quote.provider === "Kayak") return "Prix Kayak / Aviasales";
    if (quote.provider) return `Prix ${quote.provider} du jour`;
    return "Prix du jour";
  }
  if (quote.source === "tariff") return "Tarif officiel SNCF";
  if (quote.provider === "carburant + péages") return "Coût estimé (carburant + péages)";
  if (quote.provider?.includes("Trainline") || quote.provider?.includes("Aviasales") || quote.provider?.includes("FlixBus")) {
    return `Prix partiel (${quote.provider}) · reste estimé`;
  }
  if (quote.max != null && quote.max > quote.amount) return "Estimation : le prix dépend de la date de réservation";
  return "Prix estimé";
}
