"use client";

import { Document, Font, Image, Link, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import type { BundlePdfModel, PdfHotel, PdfLeg, PdfLink, PdfRoadmapBlock } from "@/src/utils/bundle-pdf";
import { pdfSafe } from "@/src/utils/bundle-pdf";

Font.registerHyphenationCallback((word) => [word]);

const PDF_FONT = "DejaVu Sans";
let registeredFontsBase: string | null = null;

/** `base` is the site origin in the browser, or the `public` folder path when rendering in Node. */
export function registerPdfFonts(base: string): void {
  if (registeredFontsBase === base) return;
  Font.register({
    family: PDF_FONT,
    fonts: [
      { src: `${base}/fonts/pdf/DejaVuSans.ttf` },
      { src: `${base}/fonts/pdf/DejaVuSans-Bold.ttf`, fontWeight: "bold" },
    ],
  });
  registeredFontsBase = base;
}

/** Pre-register fonts once the PDF chunk has been preloaded (without racing asset fetches on slow links). */
export function preloadPdfAssets(): void {
  if (typeof window === "undefined") return;
  registerPdfFonts(window.location.origin);
}

const NUIT = "#16153a";
const BILLET = "#d23f24";
const MUTED = "#5a5b78";
const PAGE = "#f5f6fa";
const LINE = "#e3e4ee";
const OK = "#0b7f58";

function siteImage(path: string): string | null {
  if (typeof window === "undefined") return null;
  return `${window.location.origin}${path}`;
}

const styles = StyleSheet.create({
  page: {
    paddingTop: 28,
    paddingHorizontal: 28,
    paddingBottom: 46,
    backgroundColor: PAGE,
    fontFamily: PDF_FONT,
    fontSize: 10,
    color: NUIT,
  },
  header: {
    backgroundColor: NUIT,
    color: "#ffffff",
    borderRadius: 12,
    overflow: "hidden",
  },
  headerBody: {
    padding: 16,
  },
  cover: {
    width: "100%",
    height: 88,
    objectFit: "cover",
  },
  kicker: {
    fontSize: 8,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    color: "#c8c9dc",
    marginBottom: 6,
  },
  event: {
    fontSize: 16,
    fontFamily: PDF_FONT,
    fontWeight: "bold",
    lineHeight: 1.25,
  },
  headerMeta: {
    color: "#e4e5f0",
    marginTop: 4,
    fontSize: 9,
    lineHeight: 1.35,
  },
  pill: {
    marginTop: 10,
    alignSelf: "flex-start",
    backgroundColor: "#2a2954",
    borderRadius: 4,
    paddingVertical: 3,
    paddingHorizontal: 6,
    fontSize: 8,
    fontFamily: PDF_FONT,
    fontWeight: "bold",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    color: "#ffffff",
  },
  totalFormula: {
    marginTop: 12,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#3a3960",
    fontSize: 9,
    color: "#e4e5f0",
  },
  totalAmount: {
    marginTop: 2,
    fontFamily: PDF_FONT,
    fontWeight: "bold",
    fontSize: 20,
    color: "#ffffff",
  },
  card: {
    marginTop: 10,
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    overflow: "hidden",
  },
  cardBody: {
    padding: 12,
  },
  banner: {
    width: "100%",
    height: 72,
    objectFit: "cover",
  },
  titleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  cardTitle: {
    fontFamily: PDF_FONT,
    fontWeight: "bold",
    fontSize: 13,
  },
  day: {
    fontSize: 9,
    color: MUTED,
  },
  booked: {
    marginTop: 3,
    fontSize: 8,
    fontFamily: PDF_FONT,
    fontWeight: "bold",
    color: OK,
    textTransform: "uppercase",
  },
  badge: {
    marginTop: 6,
    alignSelf: "flex-start",
    backgroundColor: "#e9e8f4",
    borderRadius: 4,
    paddingVertical: 3,
    paddingHorizontal: 6,
    fontSize: 7,
    fontFamily: PDF_FONT,
    fontWeight: "bold",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  clock: {
    marginTop: 8,
    fontFamily: PDF_FONT,
    fontWeight: "bold",
    fontSize: 20,
  },
  factStrong: {
    marginTop: 4,
    fontFamily: PDF_FONT,
    fontWeight: "bold",
    fontSize: 10,
  },
  fact: {
    marginTop: 1,
    fontSize: 9,
    color: MUTED,
  },
  legend: {
    marginTop: 6,
    flexDirection: "row",
    flexWrap: "wrap",
  },
  legendChip: {
    marginTop: 4,
    marginRight: 4,
    color: "#ffffff",
    borderRadius: 4,
    paddingVertical: 2,
    paddingHorizontal: 5,
    fontSize: 8,
    fontFamily: PDF_FONT,
    fontWeight: "bold",
  },
  priceRow: {
    marginTop: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  price: {
    fontFamily: PDF_FONT,
    fontWeight: "bold",
    fontSize: 18,
  },
  caption: {
    fontSize: 8,
    color: MUTED,
    textAlign: "right",
  },
  note: {
    marginTop: 8,
    backgroundColor: PAGE,
    borderRadius: 8,
    padding: 8,
    fontSize: 8,
    color: MUTED,
    lineHeight: 1.4,
  },
  conditions: {
    marginTop: 8,
    fontSize: 8,
    color: MUTED,
  },
  conditionLink: {
    marginTop: 2,
    fontSize: 8,
    color: BILLET,
    textDecoration: "underline",
  },
  button: {
    marginTop: 8,
    backgroundColor: BILLET,
    color: "#ffffff",
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    fontFamily: PDF_FONT,
    fontWeight: "bold",
    fontSize: 10,
    textDecoration: "none",
  },
  hotelName: {
    marginTop: 4,
    fontFamily: PDF_FONT,
    fontWeight: "bold",
    fontSize: 14,
  },
  whenRow: {
    marginTop: 8,
    flexDirection: "row",
  },
  when: {
    flexGrow: 1,
    flexBasis: 0,
    backgroundColor: PAGE,
    borderRadius: 8,
    padding: 8,
  },
  whenGap: {
    width: 8,
  },
  whenTitle: {
    fontSize: 8,
    color: MUTED,
  },
  whenDay: {
    marginTop: 2,
    fontFamily: PDF_FONT,
    fontWeight: "bold",
    fontSize: 10,
  },
  whenTime: {
    marginTop: 1,
    fontSize: 9,
  },
  section: {
    marginTop: 10,
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    padding: 12,
  },
  sectionTitle: {
    fontFamily: PDF_FONT,
    fontWeight: "bold",
    fontSize: 14,
  },
  roadDay: {
    marginTop: 10,
    fontSize: 8,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: MUTED,
    fontFamily: PDF_FONT,
    fontWeight: "bold",
  },
  roadPlaces: {
    marginTop: 6,
    fontFamily: PDF_FONT,
    fontWeight: "bold",
    fontSize: 10,
  },
  estimate: {
    marginTop: 3,
    fontSize: 8,
    color: MUTED,
  },
  step: {
    marginTop: 5,
    flexDirection: "row",
    alignItems: "flex-start",
  },
  chip: {
    alignSelf: "flex-start",
    color: "#ffffff",
    borderRadius: 4,
    paddingVertical: 2,
    paddingHorizontal: 5,
    fontSize: 8,
    fontFamily: PDF_FONT,
    fontWeight: "bold",
  },
  stepBody: {
    flexGrow: 1,
    flexBasis: 0,
  },
  stepPlaces: {
    fontSize: 9,
  },
  stepTimes: {
    marginTop: 1,
    fontSize: 8,
    color: MUTED,
  },
  hotelStop: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "flex-start",
  },
  hotelChip: {
    backgroundColor: MUTED,
    color: "#ffffff",
    borderRadius: 4,
    paddingVertical: 2,
    paddingHorizontal: 5,
    fontSize: 8,
    fontFamily: PDF_FONT,
    fontWeight: "bold",
    marginRight: 6,
  },
  hotelStopLabel: {
    flexGrow: 1,
    flexBasis: 0,
    fontSize: 10,
  },
  tripLink: {
    marginTop: 8,
    fontSize: 8,
    color: BILLET,
    textDecoration: "underline",
  },
  footer: {
    position: "absolute",
    bottom: 16,
    left: 28,
    right: 28,
    fontSize: 8,
    color: MUTED,
  },
});

function splitWhen(value: string, marker: string): { day: string; time: string } {
  const at = value.indexOf(marker);
  if (at < 0) return { day: value, time: "" };
  return { day: value.slice(0, at).trim(), time: value.slice(at).trim() };
}

function BookingButton({ link }: { link: PdfLink }) {
  const price = link.price ? `    ${pdfSafe(link.price)}` : "";
  return (
    <Link src={link.href} style={styles.button}>
      {`${pdfSafe(link.label)}${price}`}
    </Link>
  );
}

function LegBlock({ leg, badge }: { leg: PdfLeg; badge: string }) {
  const clock = leg.departure && leg.arrival ? `${leg.departure} → ${leg.arrival}` : leg.duration;
  const train = leg.trainBanner ? siteImage("/images/tgv.jpg") : null;
  return (
    <View style={[styles.card, { borderTopWidth: 4, borderTopColor: leg.modeColor }]} wrap={false}>
      {train ? <Image src={train} style={styles.banner} /> : null}
      <View style={styles.cardBody}>
      <View style={styles.titleRow}>
        <Text style={styles.cardTitle}>{leg.title}</Text>
        <View style={{ alignItems: "flex-end" }}>
          {leg.day ? <Text style={styles.day}>{pdfSafe(leg.day)}</Text> : null}
          {leg.booked ? <Text style={styles.booked}>Réservé</Text> : null}
        </View>
      </View>
      <Text style={styles.badge}>{pdfSafe(badge)}</Text>
      <Text style={styles.clock}>{pdfSafe(clock)}</Text>
      {leg.departLabel ? <Text style={styles.factStrong}>{pdfSafe(leg.departLabel)}</Text> : null}
      <Text style={leg.departure ? styles.fact : styles.factStrong}>{pdfSafe(leg.modes)}</Text>
      {leg.departure ? <Text style={styles.fact}>{pdfSafe(leg.duration)}</Text> : null}
      <Text style={styles.fact}>{pdfSafe(leg.transfers)}</Text>
      <Text style={styles.fact}>{pdfSafe(leg.co2)}</Text>
      {leg.legend.length > 0 ? (
        <View style={styles.legend}>
          {leg.legend.map((item, index) => (
            <Text key={`${item.label}-${index}`} style={[styles.legendChip, { backgroundColor: item.color }]}>
              {pdfSafe(item.label)}
            </Text>
          ))}
        </View>
      ) : null}
      {leg.indicative ? <Text style={styles.estimate}>Horaires estimés, en attendant ceux du jour.</Text> : null}
      {leg.localNote ? <Text style={styles.estimate}>{pdfSafe(leg.localNote)}</Text> : null}
      <View style={styles.priceRow}>
        <Text style={styles.price}>{pdfSafe(leg.price)}</Text>
        <View>
          {leg.priceCaption ? <Text style={styles.caption}>{pdfSafe(leg.priceCaption)}</Text> : null}
          {leg.soldBy ? <Text style={styles.caption}>{pdfSafe(leg.soldBy)}</Text> : null}
        </View>
      </View>
      {leg.includedNote ? <Text style={styles.note}>{pdfSafe(leg.includedNote)}</Text> : null}
      {leg.conditions.length > 0 || leg.planeNote ? <Text style={styles.conditions}>Échange et annulation</Text> : null}
      {leg.conditions.map((condition) => (
        <Link key={condition.href} src={condition.href} style={styles.conditionLink}>
          {pdfSafe(condition.label)}
        </Link>
      ))}
      {leg.planeNote ? <Text style={styles.fact}>{pdfSafe(leg.planeNote)}</Text> : null}
      {leg.links.map((link) => (
        <BookingButton key={link.href} link={link} />
      ))}
      </View>
    </View>
  );
}

function HotelBlock({ hotel }: { hotel: PdfHotel }) {
  const facts = [hotel.stars, hotel.rating, hotel.distance].filter(Boolean).join(" · ");
  const arrival = splitWhen(hotel.checkIn, " dès ");
  const departure = splitWhen(hotel.checkOut, " avant ");
  return (
    <View style={styles.card} wrap={false}>
      <View style={styles.cardBody}>
      <View style={styles.titleRow}>
        <Text style={styles.cardTitle}>Nuit</Text>
        {hotel.booked ? <Text style={styles.booked}>Réservé</Text> : null}
      </View>
      <Text style={styles.hotelName}>{pdfSafe(hotel.name)}</Text>
      {facts ? <Text style={styles.fact}>{pdfSafe(facts)}</Text> : null}
      {hotel.place ? <Text style={styles.fact}>{pdfSafe(hotel.place)}</Text> : null}
      <View style={styles.whenRow}>
        <View style={styles.when}>
          <Text style={styles.whenTitle}>Arrivée</Text>
          <Text style={styles.whenDay}>{pdfSafe(arrival.day)}</Text>
          {arrival.time ? <Text style={styles.whenTime}>{pdfSafe(arrival.time)}</Text> : null}
        </View>
        <View style={styles.whenGap} />
        <View style={styles.when}>
          <Text style={styles.whenTitle}>Départ</Text>
          <Text style={styles.whenDay}>{pdfSafe(departure.day)}</Text>
          {departure.time ? <Text style={styles.whenTime}>{pdfSafe(departure.time)}</Text> : null}
        </View>
      </View>
      <View style={styles.priceRow}>
        <Text style={styles.price}>{pdfSafe(hotel.price)}</Text>
        <View>
          {hotel.priceDetail ? <Text style={styles.caption}>{pdfSafe(hotel.priceDetail)}</Text> : null}
          <Text style={styles.caption}>{pdfSafe(hotel.soldBy)}</Text>
        </View>
      </View>
      {hotel.conditions.map((line) => (
        <Text key={line} style={styles.fact}>
          {pdfSafe(line)}
        </Text>
      ))}
      <Text style={styles.fact}>{pdfSafe(hotel.conditionsNote)}</Text>
      <BookingButton link={hotel.link} />
      </View>
    </View>
  );
}

function RoadmapBlock({ block }: { block: PdfRoadmapBlock }) {
  if (block.kind === "day") return <Text style={styles.roadDay}>{pdfSafe(block.label)}</Text>;
  if (block.kind === "hotel") {
    return (
      <View style={styles.hotelStop} wrap={false}>
        <Text style={styles.hotelChip}>Hôtel</Text>
        <Text style={styles.hotelStopLabel}>{pdfSafe(block.label)}</Text>
      </View>
    );
  }
  const times = block.departure && block.arrival ? `${block.departure} → ${block.arrival} · ${block.duration}` : block.duration;
  return (
    <View>
      <Text style={styles.roadPlaces}>{pdfSafe(`${block.title} · ${times}`)}</Text>
      {block.indicative ? <Text style={styles.estimate}>Horaires estimés, en attendant ceux du jour.</Text> : null}
      {block.steps.map((step, index) => {
        const when = step.departure && step.arrival ? `${step.departure} → ${step.arrival}` : step.departure;
        const detail = [when, step.duration, step.platform, step.wait].filter(Boolean).join(" · ");
        return (
          <View key={`${step.mode}-${index}`} style={styles.step} wrap={false}>
            <Text style={[styles.chip, { backgroundColor: step.color, marginRight: 6 }]}>{pdfSafe(step.mode)}</Text>
            <View style={styles.stepBody}>
              <Text style={styles.stepPlaces}>{pdfSafe(`${step.from} → ${step.to}`)}</Text>
              {detail ? <Text style={styles.stepTimes}>{pdfSafe(detail)}</Text> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function BundlePdfDocument({ model }: { model: BundlePdfModel }) {
  const totalLabel = `${model.total}${model.estimated ? " estimé" : ""}`;
  return (
    <Document title={pdfSafe(model.eventName)} author={model.brand} subject={pdfSafe(model.dateLabel)} language="fr">
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          {siteImage("/images/concert-crowd-hd.jpg") ? <Image src={siteImage("/images/concert-crowd-hd.jpg")!} style={styles.cover} /> : null}
          <View style={styles.headerBody}>
          <Text style={styles.kicker}>L&apos;événement</Text>
          <Text style={styles.event}>{pdfSafe(model.eventName)}</Text>
          <Text style={styles.headerMeta}>
            {pdfSafe(model.dateLabel)}
            {model.departureName ? ` · depuis ${pdfSafe(model.departureName)}` : ""}
          </Text>
          {model.eventAddress ? <Text style={styles.headerMeta}>{pdfSafe(model.eventAddress)}</Text> : null}
          <Text style={styles.pill}>{pdfSafe(model.preference)}</Text>
          <Text style={styles.totalFormula}>{pdfSafe(model.totalParts.join(" + "))}</Text>
          <Text style={styles.totalAmount}>{pdfSafe(totalLabel)}</Text>
          </View>
        </View>

        {model.hotel ? <HotelBlock hotel={model.hotel} /> : null}
        {model.dayTripNote ? <Text style={[styles.note, { marginTop: 10 }]}>{pdfSafe(model.dayTripNote)}</Text> : null}

        {model.legs.map((leg) => (
          <LegBlock key={leg.title} leg={leg} badge={model.preferenceBadge} />
        ))}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Ton programme jour par jour</Text>
          {model.roadmap.map((block, index) => (
            <RoadmapBlock key={index} block={block} />
          ))}
          {model.tripLink ? (
            <Link src={model.tripLink} style={styles.tripLink}>
              {pdfSafe(model.tripLink)}
            </Link>
          ) : null}
        </View>

        <Text
          fixed
          style={styles.footer}
          render={({ pageNumber, totalPages }) =>
            `${model.brand} · Généré le ${pdfSafe(model.generatedAt)} · ${pageNumber}/${totalPages}`
          }
        />
      </Page>
    </Document>
  );
}

export async function downloadBundlePdf(model: BundlePdfModel): Promise<void> {
  registerPdfFonts(window.location.origin);
  const blob = await pdf(<BundlePdfDocument model={model} />).toBlob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = model.fileName;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
