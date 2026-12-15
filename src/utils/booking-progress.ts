import type { BookedState, BookingKey } from "@/src/types";

export const BOOKING_ORDER: BookingKey[] = ["outbound", "hotel", "return"];

export const BOOKING_NAME: Record<BookingKey, string> = { outbound: "Aller", hotel: "Hôtel", return: "Retour" };

const BOOKING_TARGET: Record<BookingKey, string> = { outbound: "l'aller", hotel: "l'hôtel", return: "le retour" };

export interface BookingItemState {
  key: BookingKey;
  name: string;
  booked: boolean;
}

export interface BookingProgress {
  items: BookingItemState[];
  done: number;
  count: number;
  all: boolean;
  next: BookingKey | null;
}

export function bookingProgress(keys: BookingKey[], booked: BookedState): BookingProgress {
  const items = BOOKING_ORDER.filter((k) => keys.includes(k)).map((key) => ({ key, name: BOOKING_NAME[key], booked: !!booked[key] }));
  const done = items.filter((i) => i.booked).length;
  const count = items.length;
  return { items, done, count, all: count > 0 && done === count, next: items.find((i) => !i.booked)?.key ?? null };
}

export function bookingHeadline(p: BookingProgress): string {
  if (p.all) return "Tout est réservé, bon concert !";
  if (p.done === 0) return `Rien de réservé pour l'instant · ${p.count} réservation${p.count > 1 ? "s" : ""} à faire`;
  return `${p.done} sur ${p.count} réservé${p.done > 1 ? "s" : ""}`;
}

export function bookingHint(p: BookingProgress): string {
  if (p.all) return "Garde les e-mails de confirmation de chaque site. Tes horaires restent dans « Ton programme jour par jour ».";
  if (p.done === 0) return "Commence par l'aller : les places partent le plus vite. Touche « J'ai réservé » sur chaque carte une fois la réservation faite.";
  return "Touche « J'ai réservé » sur chaque carte une fois la réservation faite.";
}

export function nextBookingLabel(p: BookingProgress): string {
  return p.next ? `Réserver ${BOOKING_TARGET[p.next]}` : "Partager mon voyage";
}

export function bookingItemStatus(item: BookingItemState): string {
  return `${item.name} : ${item.booked ? "réservé" : "à réserver"}`;
}
