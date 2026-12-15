"use client";

import Image from "next/image";
import { captureEvent } from "@/src/lib/consent";
import type { BookingKey, BookViewProps, HotelMapItem, RouteOption, TripSummary } from "@/src/types";
import { getBookingLinks, getHotelBookingLink, type BookingLink } from "@/src/utils/booking";
import { formatDay, toLocalIso } from "@/src/utils/date";
import { MODE_COLOR, segmentColor } from "@/src/utils/constants/transport";
import { getHotelDistance, walkingMinutes } from "@/src/utils/hotel";
import { formatDistance, formatDuration, timeOf, legCost, spanMinutes } from "@/src/utils/format";
import { getLegTiming, resolveTimedSegments } from "@/src/utils/algorithms/timed-segments";
import { formatTransferPlatforms } from "@/src/utils/sncf-display";
import type { FlightInfo, TrainJourney } from "@/src/types";
import { LegFacts, ModeChip } from "@/src/components/trip/Leg";
import { PREFERENCE_LABEL } from "@/src/components/trip/OptionList";
import { ShareTripButton } from "@/src/components/trip/ShareTripButton";
import { PriceTag } from "@/src/components/trip/PriceTag";
import { SaveToAccount } from "@/src/components/trip/SaveToAccount";
import { HotelConditionsLine } from "@/src/components/trip/HotelConditionsLine";
import { transportConditions } from "@/src/utils/fare-conditions";
import { StepBar } from "@/src/components/trip/Steps";
import { bookingHeadline, bookingHint, bookingItemStatus, bookingProgress, nextBookingLabel, type BookingProgress } from "@/src/utils/booking-progress";
import { TripMap } from "@/src/components/trip/TripMap";
import { EndOfTripQuiz } from "@/src/components/feedback/EndOfTripQuiz";
import { IconBed, IconBus, IconCheck, IconChevron, IconExternal, IconInfo, IconStar, IconTrain, MODE_ICON } from "@/src/components/ui";

type LegItem = {
  key: "outbound" | "return";
  kind: string;
  date: string;
  option: RouteOption;
  links: BookingLink[];
  includedInRoundTrip: boolean;
};

const TICKETED = new Set(["plane", "train", "bus"]);

function legLinks(trip: TripSummary): { outbound: BookingLink[]; ret: BookingLink[]; roundTripModes: Set<string> } {
  const { outbound, ret, departure, venue, checkin, returnDate, roundTrip } = trip;
  if (!outbound) return { outbound: [], ret: [], roundTripModes: new Set() };
  const retLinks = roundTrip && ret ? getBookingLinks(ret, venue, departure, returnDate) : [];
  const retModes = new Set(retLinks.filter(l => l.provider !== "Google Maps").map(l => l.mode));
  const combined =
    roundTrip && ret ? getBookingLinks(outbound, departure, venue, checkin, { returnDateISO: returnDate }).filter((l) => l.roundTrip && retModes.has(l.mode)) : [];
  const roundTripModes = new Set<string>(combined.map((l) => l.mode));
  const single = getBookingLinks(outbound, departure, venue, checkin).filter((l) => !roundTripModes.has(l.mode));
  return {
    outbound: [...combined, ...single],
    ret: retLinks.filter((l) => !roundTripModes.has(l.mode)),
    roundTripModes,
  };
}

function linkPriceLabel(option: RouteOption, link: BookingLink): string | null {
  if (!TICKETED.has(link.mode)) return null;
  const part = option.modeQuotes?.[link.mode as "plane" | "train" | "bus"];
  if (!part) return null;
  const approx = part.source !== "live" ? "≈ " : "";
  const times = link.roundTrip ? 2 : 1;
  if (part.source !== "live" && part.max != null && part.max > part.amount) return `${part.amount * times} à ${part.max * times} €`;
  return `${approx}${part.amount * times} €`;
}

function ActionLinks({
  links,
  booked,
  onOpened,
  bookable,
  option,
}: {
  links: BookingLink[];
  booked: boolean;
  onOpened: (l: BookingLink) => void;
  bookable?: boolean;
  option?: RouteOption;
}) {
  return (
    <>
      {links.map((l, i) => {
        const primary = i === 0 && !booked;
        const verb = bookable || (l.provider !== "Google Maps" && TICKETED.has(l.mode)) ? (booked ? "Revoir sur" : "Réserver sur") : "Itinéraire sur";
        const price = option ? linkPriceLabel(option, l) : null;
        const details = [l.roundTrip ? "Aller-retour" : null, price].filter(Boolean).join(" · ");
        return (
          <a
            key={`${l.provider}-${l.mode}`}
            href={l.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onOpened(l)}
            className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-center text-[15px] font-bold transition-colors ${primary ? "bg-billet text-white hover:bg-billet-600" : "bg-white text-ink ring-1 ring-inset ring-line hover:bg-mist"
              }`}
          >
            <span className="min-w-0 flex-1 text-left leading-snug">
              {verb} {l.provider}{" "}
              {details ? <span className="block text-[13px] font-semibold tabular-nums">{details}</span> : null}
            </span>
            <IconExternal size={15} className="shrink-0" />
          </a>
        );
      })}
    </>
  );
}

function TransportConditions({ option, links }: { option: RouteOption; links: BookingLink[] }) {
  const carriers = transportConditions(option);
  const plane = links.find((l) => l.mode === "plane");
  if (!carriers.length && !plane) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-slate-500">
      Échange et annulation :
      {carriers.map((c, i) => (
        <span key={c.mode} className="inline-flex items-center gap-1.5">
          {i > 0 && "·"}
          <a
            href={c.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-ink underline underline-offset-2"
          >
            conditions {c.carrier} <IconExternal size={12} />
          </a>
        </span>
      ))}
      {plane && <span>{carriers.length ? "· " : ""}selon la compagnie aérienne, affichées sur {plane.provider}</span>}
    </p>
  );
}

function BookedToggle({ booked, onToggle }: { booked: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={booked}
      className={`flex min-h-10 items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold ${booked ? "bg-ok-soft text-ok ring-1 ring-ok" : "border border-dashed border-line text-slate-500 hover:text-ink"
        }`}
    >
      {booked ? (
        <>
          <IconCheck size={14} /> Réservé
        </>
      ) : (
        "J'ai réservé"
      )}
    </button>
  );
}

function CardTop({
  icon,
  color,
  title,
  subtitle,
  booked,
  onEdit,
}: {
  icon: React.ReactNode;
  color: string;
  title: string;
  subtitle: string;
  booked: boolean;
  onEdit: () => void;
}) {
  return (
    <div className="flex items-center gap-3 px-4 pt-3.5">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ color, backgroundColor: `${color}1f` }}>
        {icon}
      </span>
      <span className="grid min-w-0 flex-1">
        <b className="text-[15px] text-ink">{title}</b>
        <span className="text-[12px] text-slate-500">{subtitle}</span>
      </span>
      {booked ? (
        <span className="flex items-center gap-1 rounded-full bg-ok-soft px-2.5 py-1 text-[12px] font-bold text-ok">
          <IconCheck size={13} /> Réservé
        </span>
      ) : (
        <button type="button" onClick={onEdit} className="-my-2 py-2 text-[14px] font-semibold text-ink underline underline-offset-4">
          Modifier
        </button>
      )}
    </div>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="w-fit rounded-md bg-nuit-doux px-1.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink">{children}</span>
  );
}

function LegCard({
  item,
  trip,
  booked,
  onToggle,
  onEdit,
}: {
  item: LegItem;
  trip: TripSummary;
  booked: boolean;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const { option } = item;
  const journeys = item.key === "outbound" ? trip.outboundTrains : trip.returnTrains;
  const isReturn = item.key === "return";
  const timing = getLegTiming({
    option, isReturn, journey: journeys[0], flights: isReturn ? trip.returnFlights : trip.outboundFlights,
    date: isReturn ? trip.returnDate : trip.checkin, arriveBy: trip.arriveBy, leaveAfter: trip.leaveAfter,
  });
  const Icon = option.mode === "bus" ? IconBus : option.mode === "train" ? IconTrain : MODE_ICON[option.mode];
  const color = MODE_COLOR[option.mode];
  return (
    <article className={`flex flex-1 flex-col overflow-hidden rounded-2xl bg-white ${booked ? "ring-2 ring-ok" : "ring-1 ring-line"}`}>
      {option.mode === "train" && (
        <div className="relative h-28 w-full">
          <Image src="/images/tgv.jpg" alt="TGV en circulation" fill sizes="(min-width: 1024px) 320px, 100vw" className="object-cover" />
        </div>
      )}
      <CardTop
        icon={<Icon size={20} />}
        color={color}
        title={item.kind}
        subtitle={item.date}
        booked={booked}
        onEdit={onEdit}
      />
      <div className="flex flex-1 flex-col gap-2 px-4 pb-4 pt-2">
        <Badge>{trip.preference ? PREFERENCE_LABEL[trip.preference] : "Ton choix"}</Badge>
        <LegFacts
          option={option}
          journey={option.mode === "train" ? journeys[0] : undefined}
          departureDate={timing.departureDate}
          departureTime={timing.departureTime}
          arrivalTime={timing.arrivalTime}
          totalWaitMinutes={timing.segments.length ? timing.totalWaitMinutes : undefined}
        />
        <div className="mt-1 flex flex-wrap items-end justify-between gap-x-2 gap-y-0.5">
          {item.includedInRoundTrip ? (
            <span className="grid gap-0.5">
              <span className="font-display text-[22px] font-extrabold text-ink">Inclus</span>
              <span className="text-[12px] text-slate-500">Dans l&apos;aller-retour · équiv. {option.price}&nbsp;€ en aller simple</span>
            </span>
          ) : (
            <PriceTag option={option} loading={trip.pricesLoading} size="lg" className="justify-items-start" />
          )}
          {!item.includedInRoundTrip && item.links[0]?.provider !== "Google Maps" && (
            <span className="text-[12px] text-slate-500">Vendu par {item.links[0]?.provider ?? "le transporteur"}</span>
          )}
        </div>
        <TransportConditions option={option} links={item.links} />
        <div className="mt-auto grid gap-2 pt-2">
          {item.includedInRoundTrip ? (
            <p className="rounded-xl bg-page px-3 py-2.5 text-[13px] text-slate-500">
              Réserve l&apos;aller-retour depuis la carte Aller (Kayak / Trainline). Le total additionne les allers simples ; le forfait A/R chez le vendeur peut être moins cher.
            </p>
          ) : (
            <ActionLinks
              links={item.links}
              booked={booked}
              option={option}
              onOpened={(l) =>
                captureEvent("transport_booking_opened", {
                  booking_type: l.roundTrip ? "round_trip" : "one_way",
                  direction: item.key,
                  provider: l.provider,
                  transport_mode: l.mode,
                })
              }
            />
          )}
          <BookedToggle booked={booked} onToggle={onToggle} />
        </div>
      </div>
    </article>
  );
}

function HotelCard({
  hotel,
  trip,
  booked,
  onToggle,
  onEdit,
  onRemove,
}: {
  hotel: HotelMapItem;
  trip: TripSummary;
  booked: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onRemove?: () => void;
}) {
  const d = getHotelDistance(hotel, trip.venue);
  const link = getHotelBookingLink(hotel, trip.checkin, trip.stayCheckout);
  return (
    <article className={`flex flex-1 flex-col overflow-hidden rounded-2xl bg-white ${booked ? "ring-2 ring-ok" : "ring-1 ring-line"}`}>
      <div className="relative h-28 w-full bg-gradient-to-br from-navy to-ink">
        {hotel.photo ? (
          <Image src={hotel.photo} alt={hotel.name} fill sizes="(min-width: 1024px) 320px, 100vw" unoptimized className="object-cover" />
        ) : (
          <span className="flex h-full items-center justify-center text-white/50">
            <IconBed size={30} />
          </span>
        )}
      </div>
      <CardTop
        icon={<IconBed size={20} />}
        color="#45465f"
        title="Nuit"
        subtitle={`${formatDay(trip.checkin)} → ${formatDay(trip.stayCheckout)}`}
        booked={booked}
        onEdit={onEdit}
      />
      <div className="flex flex-1 flex-col gap-2 px-4 pb-4 pt-2">
        <Badge>{trip.preference ? PREFERENCE_LABEL[trip.preference] : "Ton choix"}</Badge>
        <h3 className="text-[17px] font-bold leading-snug text-ink">{hotel.name}</h3>
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[13px] text-slate-500">
          {hotel.stars ? (
            <span className="flex items-center gap-0.5 text-car" aria-label={`${hotel.stars} étoiles`}>
              {Array.from({ length: hotel.stars }).map((_, i) => (
                <IconStar key={i} size={11} />
              ))}
            </span>
          ) : null}
          {hotel.rating ? <span className="rounded bg-ok-soft px-1 font-mono font-bold text-ok">{hotel.rating}</span> : null}
          {d != null && <span>{d <= 2.5 ? `${walkingMinutes(d)} min à pied` : formatDistance(d)} de la salle</span>}
        </p>
        <div className="grid grid-cols-2 gap-2 text-[12px] text-slate-500">
          <div className="rounded-xl bg-page px-3 py-2">
            Arrivée<b className="block text-[14px] text-ink">{formatDay(trip.checkin)}</b>dès 14:00
          </div>
          <div className="rounded-xl bg-page px-3 py-2">
            Départ<b className="block text-[14px] text-ink">{formatDay(trip.stayCheckout)}</b>avant 11:00
          </div>
        </div>
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
          <span className="font-display text-[22px] font-extrabold text-ink">
            {hotel.pricePerNight ? `${trip.total.hotel} €` : "—"}
            {hotel.pricePerNight && trip.nights > 1 ? (
              <span className="font-sans text-[12px] font-medium text-slate-500"> pour {trip.nights} nuits</span>
            ) : null}
          </span>
          <span className="text-[12px] text-slate-500">Vendu par {link.provider}</span>
        </div>
        <div className="grid gap-0.5">
          <HotelConditionsLine hotel={hotel} />
          <p className="text-[12px] text-slate-500">
            {hotel.refundable === undefined
              ? `Prix public taxes comprises. Conditions d'annulation à vérifier sur ${link.provider}.`
              : `Prix public taxes comprises. Tarif et conditions à confirmer sur ${link.provider} avant de payer.`}
          </p>
        </div>
        <div className="mt-auto grid gap-2 pt-2">
          <ActionLinks
            links={[{ href: link.href, provider: link.provider, external: true, mode: "walking" }]}
            booked={booked}
            bookable
            onOpened={(l) => captureEvent("hotel_booking_opened", { provider: l.provider })}
          />
          <BookedToggle booked={booked} onToggle={onToggle} />
          {onRemove && (
            <button type="button" onClick={onRemove} className="justify-self-start py-1.5 text-[14px] font-semibold text-slate-500 underline underline-offset-4">
              Retirer l&apos;hôtel
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

function DayTripHotelNote({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="order-3 flex items-start gap-2.5 rounded-2xl border border-dashed border-line bg-white p-4 md:order-none md:col-span-2">
      <IconInfo size={18} className="mt-0.5 shrink-0 text-slate-500" />
      <div className="grid gap-2">
        <p className="text-[14px] text-slate-500">Aller-retour dans la journée : pas d&apos;hôtel proposé.</p>
        <button type="button" onClick={onAdd} className="w-fit rounded-full bg-white px-4 py-2 text-[13px] font-semibold text-ink ring-1 ring-line hover:bg-mist">
          Ajouter un hôtel
        </button>
      </div>
    </div>
  );
}

function EventCard({ trip, onEditDates, wide }: { trip: TripSummary; onEditDates: () => void; wide: boolean }) {
  const parts = [`Aller ${legCost(trip.total.outbound, trip.outbound?.mode)}`];
  if (trip.withHotel && trip.hotel) parts.push(`Hôtel ${trip.total.hotel} €`);
  if (trip.roundTrip) parts.push(`Retour ${legCost(trip.total.ret, trip.ret?.mode)}`);
  return (
    <article className={`relative flex min-h-64 flex-col overflow-hidden rounded-2xl bg-nuit p-5 text-white ${wide ? "md:col-span-2" : ""}`}>
      <Image src="/images/concert-crowd-hd.jpg" alt="" fill sizes="(min-width: 1024px) 640px, 100vw" className="object-cover" priority />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(22,21,58,0.75)_0%,rgba(22,21,58,0.2)_45%,rgba(22,21,58,0.92)_88%)]" />
      <div className="relative grid gap-1.5">
        <span className="eyebrow text-white/70">L&apos;événement</span>
        <h2 className="font-display text-[24px] font-extrabold leading-tight">{trip.venue?.name ?? "Ton événement"}</h2>
        <p className="ph-no-capture text-[14px] text-white/75">
          {trip.dateLabel} · depuis {trip.departure?.name ?? "ton départ"}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-white/15 px-3 py-1.5 text-[13px] font-semibold ring-1 ring-white/30">
            {trip.preference ? `Ton choix : ${PREFERENCE_LABEL[trip.preference].toLowerCase()}` : "Choix personnalisé"}
          </span>
          <button type="button" onClick={onEditDates} className="-my-1.5 py-1.5 text-[14px] font-semibold underline underline-offset-4">
            Modifier les dates
          </button>
        </div>
      </div>
      <div className="relative mt-auto flex flex-wrap items-baseline gap-x-2 gap-y-1 border-t border-white/20 pt-3 text-[13px] text-white/75">
        {parts.map((p, i) => (
          <span key={p} className="flex items-baseline gap-2 whitespace-nowrap">
            {i > 0 && <span className="opacity-70">+</span>}
            {p}
          </span>
        ))}
        <span className="opacity-70">=</span>
        <b className="font-display text-[26px] font-extrabold text-white">{trip.total.total} €</b>
      </div>
    </article>
  );
}

function compactModes(option: RouteOption) {
  return option.route.segments.filter((seg, i, steps) => {
    if (seg.mode === "walking" && seg.durationMinutes <= 0) return false;
    return seg.localMode || steps[i - 1]?.localMode || steps[i - 1]?.mode !== seg.mode;
  });
}

function RoadmapLeg({
  option,
  from,
  to,
  journey,
  flights,
  date,
  isReturn,
  arriveBy,
  leaveAfter,
}: {
  option: RouteOption;
  from: string;
  to: string;
  journey?: TrainJourney;
  flights?: FlightInfo[];
  date?: string;
  isReturn?: boolean;
  arriveBy?: string;
  leaveAfter?: string;
}) {
  const timedSegments = resolveTimedSegments({
    option,
    journey,
    flights,
    date,
    isReturn,
    arriveBy,
    leaveAfter,
  });
  const segments = timedSegments.length > 0 ? timedSegments : option.route.segments;
  const depTime = toLocalIso(segments[0]?.departureTime) ?? undefined;
  const arrTime = toLocalIso(segments[segments.length - 1]?.arrivalTime) ?? undefined;

  return (
    <details className="group rounded-xl bg-page">
      <summary className="flex cursor-pointer list-none items-center gap-2 p-3 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-[13px] font-semibold text-ink">
          <span className="break-words">{from}</span>
          {compactModes(option).map((seg, i) => {
            const Icon = MODE_ICON[seg.mode];
            return (
              <span key={i} className="flex items-center gap-1.5">
                <span className="text-slate-400">→</span>
                <span className="flex h-6 w-6 items-center justify-center rounded-md text-white" style={{ backgroundColor: segmentColor(seg) }}>
                  <Icon size={14} />
                </span>
              </span>
            );
          })}
          <span className="text-slate-400">→</span>
          <span className="break-words">{to}</span>
          <span className="w-full text-[12px] font-normal text-slate-500">
            {depTime && arrTime ? (
              <span className="font-mono font-bold text-ink mr-1">
                {timeOf(depTime)} → {timeOf(arrTime)} ·{" "}
              </span>
            ) : null}
            {formatDuration(spanMinutes(depTime, arrTime) ?? option.durationMin)} · <span className="group-open:hidden">voir les étapes</span>
            <span className="hidden group-open:inline">masquer les étapes</span>
          </span>
        </span>
        <IconChevron size={16} className="shrink-0 rotate-90 text-slate-500 transition-transform group-open:-rotate-90" />
      </summary>
      <ol className="grid gap-2 px-3 pb-3">
        {segments.map((seg, i) => {
          const next = segments[i + 1];
          const transferPlatforms =
            seg.waitTimeMinutes != null && seg.waitTimeMinutes > 0
              ? formatTransferPlatforms(seg.arrivalPlatform, next?.departurePlatform)
              : null;
          return (
            <li key={i} className="flex min-w-0 flex-col items-start gap-1 text-[13px]">
              <ModeChip mode={seg.mode} label={seg.label} localMode={seg.localMode} />
              <span className="min-w-0 max-w-full break-words text-ink">
                {seg.from.name} → {seg.to.name}
                <span className="block text-[12px] text-slate-500">
                  {timeOf(seg.departureTime) && timeOf(seg.arrivalTime) && (
                    <span className="font-mono font-bold text-ink mr-1.5">
                      {timeOf(seg.departureTime)} → {timeOf(seg.arrivalTime)} ·
                    </span>
                  )}
                  {formatDuration(seg.durationMinutes)}
                  {seg.departurePlatform && (
                    <span className="ml-1.5 rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink ring-1 ring-line">
                      Voie {seg.departurePlatform}
                    </span>
                  )}
                </span>
                {next && seg.waitTimeMinutes != null && seg.waitTimeMinutes > 0 && (
                  <span className="mt-0.5 inline-flex flex-wrap items-center gap-1.5 rounded bg-billet-soft px-1.5 py-0.5 text-[11px] font-semibold text-ink">
                    <span>{formatDuration(seg.waitTimeMinutes)} d&apos;attente à {seg.to.name}</span>
                    {transferPlatforms && (
                      <span className="rounded bg-white/80 px-1 py-0.5 font-mono text-[11px] font-bold text-ink">
                        {transferPlatforms}
                      </span>
                    )}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </details>
  );
}

function Roadmap({ trip }: { trip: TripSummary }) {
  const home = trip.departure?.name ?? "Départ";
  const venue = trip.venue?.name ?? "Événement";
  return (
    <div className="grid gap-3 rounded-2xl bg-white p-4 ring-1 ring-line">
      <h3 className="text-[17px] font-bold text-ink">Ton programme jour par jour</h3>
      <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-slate-500">{formatDay(trip.checkin)}</span>
      {trip.outbound && (
        <RoadmapLeg
          option={trip.outbound}
          from={home}
          to={venue}
          journey={trip.outboundTrains[0]}
          flights={trip.outboundFlights}
          date={trip.checkin}
          arriveBy={trip.arriveBy}
          isReturn={false}
        />
      )}
      {trip.withHotel && trip.hotel && (
        <div className="flex items-start gap-2 text-[13px]">
          <span className="rounded-md bg-walk px-1.5 py-0.5 font-mono text-[11px] font-bold text-white">Hôtel</span>
          <span className="min-w-0 break-words text-ink">{trip.hotel.name}, à partir de 14:00</span>
        </div>
      )}
      {trip.roundTrip && trip.ret && (
        <>
          <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-slate-500">{formatDay(trip.returnDate)}</span>
          <RoadmapLeg
            option={trip.ret}
            from={venue}
            to={home}
            journey={trip.returnTrains[0]}
            flights={trip.returnFlights}
            date={trip.returnDate}
            leaveAfter={trip.leaveAfter}
            isReturn={true}
          />
        </>
      )}
    </div>
  );
}

function Progress({ progress }: { progress: BookingProgress }) {
  return (
    <div
      role="status"
      className={`grid gap-3 rounded-2xl p-4 md:col-span-2 ${progress.all ? "bg-ok-soft ring-2 ring-ok" : "bg-white ring-1 ring-line"}`}
    >
      <div className="grid gap-1">
        <b className={`flex items-center gap-1.5 text-[16px] ${progress.all ? "text-ok" : "text-ink"}`}>
          {progress.all && <IconCheck size={16} />}
          {bookingHeadline(progress)}
        </b>
        <span className="text-[13px] text-slate-500">{bookingHint(progress)}</span>
      </div>
      <ul className="flex flex-wrap gap-2">
        {progress.items.map((item) => (
          <li
            key={item.key}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold ${
              item.booked ? "bg-ok-soft text-ok ring-1 ring-ok" : "bg-white text-slate-500 ring-1 ring-line"
            }`}
          >
            {item.booked && <IconCheck size={13} />}
            {bookingItemStatus(item)}
          </li>
        ))}
      </ul>
      <div className="h-2 overflow-hidden rounded bg-line">
        <div
          className="h-full rounded bg-ok transition-[width] duration-300"
          style={{ width: `${progress.count ? Math.round((progress.done / progress.count) * 100) : 0}%` }}
        />
      </div>
    </div>
  );
}

function BookNextAction({ progress, onNext }: { progress: BookingProgress; onNext: () => void }) {
  return (
    <>
      <div className="grid min-w-0 gap-0.5">
        <span className="text-[12px] text-slate-500">Réservations</span>
        <span className={`flex items-center gap-1 text-[16px] font-bold leading-tight ${progress.all ? "text-ok" : "text-ink"}`}>
          {progress.all && <IconCheck size={15} />}
          {progress.all ? "Tout est réservé" : `${progress.done} sur ${progress.count}`}
        </span>
      </div>
      <button
        type="button"
        onClick={onNext}
        className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-ink px-6 text-[16px] font-bold text-white transition-colors hover:bg-navy-700 lg:flex-none"
      >
        {nextBookingLabel(progress)}
      </button>
    </>
  );
}

function scrollToCard(key: BookingKey) {
  const el = document.getElementById(`reserver-${key}`);
  if (!el) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
  el.focus({ preventScroll: true });
}

export function BookView({ bundleId, trip, booked, onToggleBooked, onGo, onOpenPanel, onShare, onAddHotel, onRemoveHotel }: BookViewProps) {
  const links = legLinks(trip);
  const legs: LegItem[] = [];
  if (trip.outbound) {
    legs.push({ key: "outbound", kind: "Aller", date: formatDay(trip.checkin), option: trip.outbound, links: links.outbound, includedInRoundTrip: false });
  }
  if (trip.roundTrip && trip.ret) {
    legs.push({
      key: "return",
      kind: "Retour",
      date: formatDay(trip.returnDate),
      option: trip.ret,
      links: links.ret,
      includedInRoundTrip: links.ret.length === 0 && links.roundTripModes.size > 0,
    });
  }
  const hasHotel = trip.withHotel && !!trip.hotel;
  const keys: BookingKey[] = [...legs.map((l) => l.key), ...(hasHotel ? (["hotel"] as BookingKey[]) : [])];
  const progress = bookingProgress(keys, booked);
  // Retour ou hôtel encore en chargement : la liste des réservations n'est pas complète.
  // Un trajet restauré du bundle compte même pendant le recalcul des options.
  const itemsSettled = !!trip.outbound && (!trip.roundTrip || !!trip.ret || !trip.optionsLoading) && !(trip.withHotel && !trip.hotel && trip.hotelLoading);
  const toggleBooked = (key: BookingKey) => {
    onToggleBooked(key);
    if (itemsSettled && !booked[key] && keys.includes(key) && progress.done === keys.length - 1) {
      captureEvent("bundle_fully_booked", { items: keys.length, round_trip: trip.roundTrip, with_hotel: hasHotel });
    }
  };
  const removeHotel = () => {
    onRemoveHotel();
    if (itemsSettled && hasHotel && !booked.hotel && legs.length > 0 && legs.every((l) => booked[l.key])) {
      captureEvent("bundle_fully_booked", { items: legs.length, round_trip: trip.roundTrip, with_hotel: false });
    }
  };
  const outboundLeg = legs.find((l) => l.key === "outbound");
  const returnLeg = legs.find((l) => l.key === "return");
  const legCard = (l: LegItem | undefined, wide = false) =>
    l ? (
      <div id={`reserver-${l.key}`} tabIndex={-1} className={`flex scroll-mt-24 flex-col ${wide ? "md:col-span-2" : ""}`}>
        <LegCard
          item={l}
          trip={trip}
          booked={!!booked[l.key]}
          onToggle={() => toggleBooked(l.key)}
          onEdit={() => onOpenPanel(l.key)}
        />
      </div>
    ) : null;

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-4 px-4 pb-28 pt-5 md:px-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-x-8 lg:gap-y-6 lg:pb-8 lg:pt-8">
      <StepBar current="book" onGo={onGo}>
        <BookNextAction progress={progress} onNext={() => (progress.next ? scrollToCard(progress.next) : onShare())} />
      </StepBar>

      <div className="grid content-start gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[14px] text-slate-500">Envoie le même plan à toute ta bande.</p>
          <ShareTripButton onShare={onShare} />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <EventCard trip={trip} onEditDates={() => onOpenPanel("dates")} wide={!hasHotel} />
          {hasHotel && trip.hotel && (
            <div id="reserver-hotel" tabIndex={-1} className="order-3 flex scroll-mt-24 flex-col md:order-none">
              <HotelCard
                hotel={trip.hotel}
                trip={trip}
                booked={!!booked.hotel}
                onToggle={() => toggleBooked("hotel")}
                onEdit={() => onOpenPanel("hotel")}
                onRemove={trip.sameDay ? removeHotel : undefined}
              />
            </div>
          )}
          {trip.sameDay && !trip.withHotel && <DayTripHotelNote onAdd={onAddHotel} />}
          <div className="order-2 md:order-none md:contents">{legCard(outboundLeg, !returnLeg)}</div>
          <div className="order-4 md:order-none md:contents">{legCard(returnLeg)}</div>
          <div className="order-5 md:order-none md:col-span-2">
            <Progress progress={progress} />
          </div>
          {bundleId && (
            <div className="order-6 md:order-none md:col-span-2">
              <SaveToAccount bundleId={bundleId} />
            </div>
          )}
        </div>
        <details className="overflow-hidden rounded-2xl bg-white ring-1 ring-line lg:hidden">
          <summary className="px-4 py-3 text-[14px] font-semibold text-ink">Programme jour par jour et carte</summary>
          <div className="grid gap-3 border-t border-line p-3">
            <TripMap trip={trip} />
            <Roadmap trip={trip} />
          </div>
        </details>
      </div>

      <aside className="hidden lg:grid lg:content-start lg:gap-4">
        <TripMap trip={trip} />
        <Roadmap trip={trip} />
      </aside>

      <EndOfTripQuiz />
    </div>
  );
}
