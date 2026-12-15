import { siteConfig } from "@/src/config/site";
import type { BundleSnapshot, Location, PriceQuote, RouteOption } from "@/src/types";
import { getBookingLinks, getHotelBookingLink } from "@/src/utils/booking";
import { addDaysIso, dateOnly, formatDay, isSameDayTrip } from "@/src/utils/date";
import { escapeHtml, formatDuration, spanMinutes, timeOf } from "@/src/utils/format";
import { modeSummary, stayNights, transferLabel, tripTotal } from "@/src/utils/trip";
import { resolveTimedSegments } from "@/src/utils/algorithms/timed-segments";

const FONT = "Figtree,'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,Helvetica,Arial,sans-serif";
const NUIT = "#16153a";
const BILLET = "#d23f24";
const INK_SOFT = "#45465f";
const MUTED = "#5a5b78";
const LINE = "#e3e4ee";
const PAGE = "#f5f6fa";

export interface RecapLink {
  provider: string;
  href: string;
}

export interface RecapLeg {
  title: string;
  day: string;
  from: string;
  to: string;
  summary: string;
  departure: string;
  arrival: string;
  duration: string;
  price: string;
  links: RecapLink[];
}

export interface RecapHotel {
  name: string;
  place: string;
  stay: string;
  price: string;
  link: RecapLink;
}

export interface TripRecap {
  siteUrl: string;
  tripLink: string;
  eventName: string;
  eventAddress: string;
  dateLabel: string;
  legs: RecapLeg[];
  hotel: RecapHotel | null;
  total: string;
  estimated: boolean;
}

const capitalize = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const euros = (n: number) => `${Math.round(n)} €`;

const MAX_LABEL = 120;

/**
 * Names and addresses come from the stored trip, which anyone with the link can edit. One short line
 * without a clickable web address: the recap must not carry a stranger's message from our domain.
 */
export function plainLabel(value: string | null | undefined): string {
  const line = (value ?? "")
    .replace(/[\s\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e]+/g, " ")
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S*/gi, "")
    .replace(/\bwww\.\S*/gi, "")
    .replace(/([\p{L}\p{N}-])\.(?=\p{L})/gu, "$1. ")
    .replace(/ {2,}/g, " ")
    .trim();
  return line.length > MAX_LABEL ? `${line.slice(0, MAX_LABEL - 1).trimEnd()}…` : line;
}

function quoteLabel(option: RouteOption): string {
  const quote: PriceQuote | undefined = option.quote;
  if (!quote) return option.price > 0 ? `≈ ${euros(option.price)}` : "";
  if (quote.source !== "live" && quote.max != null && quote.max > quote.amount) return `de ${quote.amount} à ${euros(quote.max)}`;
  if (quote.source === "estimate") return `≈ ${euros(quote.amount)}`;
  return euros(quote.amount);
}

function absolute(siteUrl: string, href: string): string {
  return href.startsWith("/") ? `${siteUrl}${href}` : href;
}

function buildLeg(
  title: string,
  option: RouteOption,
  from: Location | null,
  to: Location | null,
  date: string,
  siteUrl: string,
  timing: { arriveBy?: string; leaveAfter?: string; isReturn: boolean },
): RecapLeg {
  const segments = resolveTimedSegments({ option, date, arriveBy: timing.arriveBy, leaveAfter: timing.leaveAfter, isReturn: timing.isReturn });
  const departure = timeOf(segments[0]?.departureTime ?? "");
  const arrival = timeOf(segments[segments.length - 1]?.arrivalTime ?? "");
  return {
    title,
    day: capitalize(formatDay(date)),
    from: plainLabel(from?.name),
    to: plainLabel(to?.name),
    summary: `${modeSummary(option)} · ${transferLabel(option)}`,
    departure,
    arrival,
    duration: formatDuration(spanMinutes(segments[0]?.departureTime, segments[segments.length - 1]?.arrivalTime) ?? option.durationMin),
    price: quoteLabel(option),
    links: getBookingLinks(option, from, to, date).map((l) => ({ provider: l.provider, href: absolute(siteUrl, l.href) })),
  };
}

export function buildTripRecap(snap: BundleSnapshot, siteUrl: string, uuid: string): TripRecap {
  const site = siteUrl.replace(/\/$/, "");
  const { departure, venue, checkin, checkout, roundTrip } = snap;
  const hotelOptIn = !!snap.hotelOptIn;
  const sameDay = isSameDayTrip(roundTrip, checkin, checkout);
  const withHotel = !sameDay || hotelOptIn;
  const dayTrip = sameDay && !hotelOptIn;
  const stayCheckout = !checkin ? "" : roundTrip && checkout && !sameDay ? dateOnly(checkout) : addDaysIso(checkin, 1);
  const returnDate = roundTrip ? (sameDay && hotelOptIn ? stayCheckout : dateOnly(checkout)) : "";
  const nights = stayNights(checkin, stayCheckout);
  const hotel = withHotel ? snap.selectedHotel : null;

  const legs: RecapLeg[] = [];
  if (snap.outboundOption && checkin) {
    legs.push(buildLeg("Aller", snap.outboundOption, departure, venue, dateOnly(checkin), site, { arriveBy: snap.arriveBy, isReturn: false }));
  }
  if (roundTrip && snap.returnOption && returnDate) {
    legs.push(buildLeg("Retour", snap.returnOption, venue, departure, returnDate, site, { leaveAfter: snap.leaveAfter, isReturn: true }));
  }

  const total = tripTotal({ outbound: snap.outboundOption, ret: snap.returnOption, hotel, nights, roundTrip, withHotel });
  const hotelUnpriced = !!hotel && !hotel.pricePerNight;

  let dateLabel = capitalize(formatDay(checkin));
  if (roundTrip && checkout) {
    dateLabel = dayTrip ? `${dateLabel}, aller-retour dans la journée` : `${dateLabel} → ${formatDay(sameDay ? stayCheckout : checkout)}`;
  } else if (checkin) {
    dateLabel = `${dateLabel}, aller simple`;
  }

  return {
    siteUrl: site,
    tripLink: `${site}/${uuid}/reserver`,
    eventName: plainLabel(venue?.name) || "Ton événement",
    eventAddress: plainLabel(venue?.address),
    dateLabel,
    legs,
    hotel: hotel
      ? {
          name: plainLabel(hotel.name),
          place: plainLabel(hotel.locationName),
          stay: `${nights} nuit${nights > 1 ? "s" : ""}, du ${formatDay(checkin)} au ${formatDay(stayCheckout)}`,
          price: hotel.pricePerNight ? `${euros(hotel.pricePerNight * nights)} (${euros(hotel.pricePerNight)} la nuit)` : "Prix à voir sur Booking.com",
          link: getHotelBookingLink(hotel, checkin, stayCheckout),
        }
      : null,
    total: total.total > 0 ? euros(total.total) : "",
    estimated: !total.allLive || hotelUnpriced,
  };
}

export function recapEmailSubject(recap: TripRecap): string {
  return `Ton voyage pour ${recap.eventName}`;
}

export function recapEmailText(recap: TripRecap): string {
  const lines = [
    `Ton voyage pour ${recap.eventName}`,
    [recap.dateLabel, recap.eventAddress].filter(Boolean).join(" · "),
    "",
  ];
  for (const leg of recap.legs) {
    lines.push(`${leg.title.toUpperCase()} · ${leg.day}`);
    lines.push(`${leg.from} → ${leg.to}`);
    lines.push(`${leg.summary} · ${leg.duration}${leg.departure && leg.arrival ? ` · départ ${leg.departure}, arrivée ${leg.arrival}` : ""}`);
    if (leg.price) lines.push(`Prix : ${leg.price}`);
    for (const l of leg.links) lines.push(`Réserver sur ${l.provider} : ${l.href}`);
    lines.push("");
  }
  if (recap.hotel) {
    lines.push("HÔTEL");
    lines.push(`${recap.hotel.name}${recap.hotel.place ? `, ${recap.hotel.place}` : ""}`);
    lines.push(recap.hotel.stay);
    lines.push(`Prix : ${recap.hotel.price}`);
    lines.push(`Réserver sur ${recap.hotel.link.provider} : ${recap.hotel.link.href}`);
    lines.push("");
  }
  if (recap.total) lines.push(`Total${recap.estimated ? " estimé" : ""} : ${recap.total}`, "");
  lines.push(
    "Horaires indicatifs : ils se confirment au moment de réserver chez chaque partenaire.",
    "",
    "Retrouve et modifie ton voyage :",
    recap.tripLink,
    "",
    "Bundle Events — Tu veux aller à un évènement ? On t'organise le déplacement.",
  );
  return lines.join("\n");
}

function button(href: string, label: string, primary: boolean): string {
  const bg = primary ? BILLET : NUIT;
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;display:inline-table;margin:8px 8px 0 0"><tr><td bgcolor="${bg}" style="border-radius:12px"><a href="${escapeHtml(href)}" target="_blank" style="display:inline-block;padding:11px 18px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px">${label}&nbsp;&#8599;</a></td></tr></table>`;
}

function section(eyebrow: string, body: string): string {
  return `<tr><td style="padding:0 40px 20px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border:1px solid ${LINE};border-radius:16px"><tr><td style="padding:18px 20px">
<p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:${MUTED}">${eyebrow}</p>${body}</td></tr></table></td></tr>`;
}

function legHtml(leg: RecapLeg): string {
  const times = leg.departure && leg.arrival ? `<span style="font-family:'JetBrains Mono',Consolas,monospace">${escapeHtml(leg.departure)} → ${escapeHtml(leg.arrival)}</span> · ` : "";
  const body = `<p style="margin:0;font-size:17px;font-weight:800;color:${NUIT}">${escapeHtml(leg.from)} → ${escapeHtml(leg.to)}</p>
<p style="margin:6px 0 0;font-size:14px;line-height:1.5;color:${INK_SOFT}">${times}${escapeHtml(leg.duration)} · ${escapeHtml(leg.summary)}</p>
${leg.price ? `<p style="margin:6px 0 0;font-size:15px;font-weight:700;color:${NUIT}">${escapeHtml(leg.price)}</p>` : ""}
${leg.links.map((l) => button(l.href, `Réserver sur ${escapeHtml(l.provider)}`, false)).join("")}`;
  return section(`${escapeHtml(leg.title)} · ${escapeHtml(leg.day)}`, body);
}

function hotelHtml(hotel: RecapHotel): string {
  const body = `<p style="margin:0;font-size:17px;font-weight:800;color:${NUIT}">${escapeHtml(hotel.name)}</p>
${hotel.place ? `<p style="margin:4px 0 0;font-size:14px;color:${INK_SOFT}">${escapeHtml(hotel.place)}</p>` : ""}
<p style="margin:6px 0 0;font-size:14px;color:${INK_SOFT}">${escapeHtml(hotel.stay)}</p>
<p style="margin:6px 0 0;font-size:15px;font-weight:700;color:${NUIT}">${escapeHtml(hotel.price)}</p>
${button(hotel.link.href, `Réserver sur ${escapeHtml(hotel.link.provider)}`, false)}`;
  return section("Hôtel", body);
}

export function recapEmailHtml(recap: TripRecap): string {
  const trip = escapeHtml(recap.tripLink);
  const subtitle = [recap.dateLabel, recap.eventAddress].filter(Boolean).map(escapeHtml).join(" · ");
  const total = recap.total
    ? `<tr><td style="padding:0 40px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;background:${PAGE};border-radius:16px"><tr>
<td style="padding:16px 20px;font-size:15px;font-weight:700;color:${NUIT}">Total${recap.estimated ? " estimé" : ""}</td>
<td align="right" style="padding:16px 20px;font-size:22px;font-weight:800;color:${NUIT}">${escapeHtml(recap.total)}</td></tr></table></td></tr>`
    : "";

  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Bundle Events</title></head>
<body style="margin:0;padding:0;background:${PAGE}">
<div style="display:none;max-height:0;overflow:hidden">Trajets, hôtel et liens de réservation pour ${escapeHtml(recap.eventName)}.</div>
<div style="margin:0;padding:32px 16px;background:${PAGE};font-family:${FONT};-webkit-font-smoothing:antialiased">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;border-collapse:separate;background:#ffffff;border:1px solid ${LINE};border-radius:24px;overflow:hidden">
        <tr><td bgcolor="${NUIT}" style="background:${NUIT};padding:32px 40px 36px">
          <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>
            <td style="vertical-align:middle"><img src="${siteConfig.emailLogoUrl}" width="40" height="40" alt="" style="display:block;border-radius:10px"></td>
            <td style="vertical-align:middle;padding-left:12px;font-size:18px;font-weight:800;color:#ffffff;letter-spacing:-0.01em">Bundle Events</td>
          </tr></table>
          <p style="margin:28px 0 0;font-size:12px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#c9c9e0">Ton voyage pour</p>
          <h1 style="margin:6px 0 0;font-size:30px;line-height:1.1;font-weight:800;letter-spacing:-0.02em;color:#ffffff">${escapeHtml(recap.eventName)}</h1>
          ${subtitle ? `<p style="margin:10px 0 0;font-size:15px;line-height:1.5;color:#e3e4ee">${subtitle}</p>` : ""}
        </td></tr>
        <tr><td bgcolor="${BILLET}" style="background:${BILLET};height:4px;line-height:4px;font-size:0">&nbsp;</td></tr>
        <tr><td style="padding:28px 40px 20px">
          <p style="margin:0;font-size:16px;line-height:1.6;color:${INK_SOFT}">Voici ton voyage complet. Réserve chaque étape chez le partenaire, puis coche-la sur ta page pour suivre où tu en es.</p>
        </td></tr>
        ${recap.legs.map(legHtml).join("")}
        ${recap.hotel ? hotelHtml(recap.hotel) : ""}
        ${total}
        <tr><td style="padding:0 40px 32px">
          <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr><td bgcolor="${BILLET}" style="border-radius:12px">
            <a href="${trip}" target="_blank" style="display:inline-block;padding:15px 30px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px">Voir mon voyage&nbsp;&rarr;</a>
          </td></tr></table>
          <p style="margin:20px 0 0;font-size:13px;line-height:1.6;color:${MUTED}">Horaires indicatifs : ils se confirment au moment de réserver chez chaque partenaire. Si le bouton ne marche pas, copie ce lien&nbsp;:<br>
            <a href="${trip}" target="_blank" style="color:#a8321a;word-break:break-all;text-decoration:none">${trip}</a>
          </p>
        </td></tr>
        <tr><td style="padding:20px 40px 28px;border-top:1px solid ${LINE}">
          <p style="margin:0;font-size:12px;line-height:1.6;color:${MUTED}">
            Tu reçois cet e-mail car ton adresse a été saisie sur Bundle&nbsp;Events pour garder ce voyage.<br>
            <strong style="color:${NUIT}">Bundle&nbsp;Events</strong> — Tu veux aller à un évènement&nbsp;? On t'organise le déplacement.
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</div>
</body></html>`;
}
