"""Build a nationwide 2027 catalog from public bulk exports."""
import csv
from concurrent.futures import ThreadPoolExecutor
from threading import Lock
import fcntl
import gzip
import io
import json
import os
import re
import sys
import time
import unicodedata
from datetime import date, datetime, timezone, timedelta
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen
from zoneinfo import ZoneInfo

MUSEOFILE = "https://ministere-culture.s3.sbg.io.cloud.ovh.net/POP/museofile.csv"
AGENDA = "https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/evenements-publics-openagenda/records"
TARGET = Path(__file__).resolve().parents[1] / "src/data/eventMock.json"
PARIS = ZoneInfo("Europe/Paris")
KEYWORDS = {
    "concert": ["concert"],
    "festival": ["festival"],
    "spectacle": ["spectacle", "théâtre", "humour"],
    "sport": ["sport", "match", "marathon", "rugby", "football"],
    "caritatif": ["caritatif", "solidarité", "bénévolat", "solidaire"],
    "politique": ["débat", "politique", "citoyenneté"],
    "expo": ["exposition", "expo"],
    "musee": ["musée"],
}


def flags(category):
    return {key: key == category for key in KEYWORDS}


def museums():
    with urlopen(MUSEOFILE, timeout=30) as response:
        for row in csv.DictReader(io.TextIOWrapper(response, encoding="utf-8-sig"), delimiter="|"):
            try:
                lat, lng = map(float, row["Coordonnees"].split(","))
            except ValueError:
                continue
            if not (-90 <= lat <= 90 and -180 <= lng <= 180) or not (lat or lng):
                continue
            if not all(row[k].strip() for k in ("Identifiant", "Nom_officiel", "Ville")):
                continue
            yield dict(id="museofile-" + row["Identifiant"], name=row["Nom_officiel"].strip(),
                       city=row["Ville"].strip(), address=row["Adresse"].strip(),
                       coords=dict(lat=lat, lng=lng), categories=flags("musee"),
                       sourceUrl="https://pop.culture.gouv.fr/notice/museo/" + row["Identifiant"])


SOURCES = {
    "oa": AGENDA.removesuffix("/records"),
    "idf": "https://opendata.iledefrance.fr/api/explore/v2.1/catalog/datasets/evenements-publics-cibul",
    "paris": "https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/que-faire-a-paris-",
}
TOURISM = "https://www.data.gouv.fr/api/1/datasets/5b598be088ee387c0c353714/"
RUN = "https://localrun.fr/donnees/courses-a-venir.json"
KEYWORDS["sport"] += ["sportsevent", "sportscompetition", "trail", "sports"]
KEYWORDS["spectacle"] += ["theaterevent", "cirque", "danse", "opera", "comédie"]
KEYWORDS["expo"] += ["exhibition", "expositions"]
KEYWORDS["politique"] += ["conférence", "conference"]
KEYWORDS["concert"] += ["concerts"]
KEYWORDS["musee"] += ["musées"]


def get(url):
    for delay in (0, 3, 15):
        if delay:
            time.sleep(delay)
        try:
            return download(url)
        except (OSError, EOFError):
            if delay == 15:
                raise


def download(url):
    with urlopen(url, timeout=180) as response:
        raw = response.read()
    return gzip.decompress(raw) if raw.startswith(b"\x1f\x8b") else raw


def export(key):
    a, b = ("date_start", "date_end") if key == "paris" else ("firstdate_begin", "lastdate_end")
    fields = ("id,url,title,date_start,date_end,occurrences,address_name,address_street,address_zipcode,address_city,lat_lon,qfap_tags"
              if key == "paris" else
              "uid,title_fr,canonicalurl,keywords_fr,location_city,location_address,location_name,location_postalcode,"
              "location_coordinates,location_countrycode,firstdate_begin,lastdate_end,timings,status,attendancemode")
    where = f"{a} < date'2028-01-02' AND {b} >= date'2026-12-31'"
    return json.loads(get(SOURCES[key] + "/exports/json?" + urlencode(dict(select=fields, where=where))))


def norm(text):
    text = unicodedata.normalize("NFD", text.lower().replace("œ", "oe"))
    return " ".join(re.findall("[a-z0-9]+", re.sub("[\u0300-\u036f]", "", text)))


def record(uid, name, city, postal, address, lat, lng, url, tags, periods, venue=""):
    if not name or not city or not url or not url.startswith("https://"):
        return
    try:
        lat, lng = float(lat), float(lng)
    except (ValueError, TypeError):
        return
    if not (-90 <= lat <= 90 and -180 <= lng <= 180) or not (lat or lng):
        return
    postal = str(postal or "").replace(" ", "")
    if postal.isdigit() and len(postal) == 4:
        postal = postal.zfill(5)
    if not (41 <= lat <= 51.2 and -5.3 <= lng <= 9.7) and not postal.startswith(("97", "98")):
        return
    valid = set()
    for start, end in periods:
        try:
            a, b = date.fromisoformat(start[:10]), date.fromisoformat(end[:10])
        except (ValueError, TypeError):
            continue
        if a <= b and a.year <= 2027 <= b.year:
            # Some feeds report midnight on the same day as an afternoon start.
            # Retain the confirmed date without guessing when the session ends.
            if a == b and end < start:
                start, end = a.isoformat(), b.isoformat()
            valid.add((start, end))
    if not valid:
        return
    slots = sorted(valid)
    tokens = set(norm(name + " " + str(tags)).split())
    categories = {key: any(norm(w) in tokens for w in words) for key, words in KEYWORDS.items()}
    if "musee" in norm(venue or "").split():
        categories["musee"] = True
    city = re.sub(r"^(Paris|Lyon|Marseille) \d+.*$", r"\1", city.strip(), flags=re.I)
    return dict(id=uid, name=name.strip(), city=city, postalCode=postal or "", address=address or "",
                coords=dict(lat=lat, lng=lng), categories=categories, sourceUrl=url,
                startDate=slots[0][0][:10], endDate=max(end[:10] for _, end in slots), periods=slots)


def agenda(key):
    for r in export(key):
        if r["location_countrycode"] != "FR" or json.loads(r["status"] or "{}").get("id") in (3, 4, 6):
            continue
        if json.loads(r["attendancemode"] or "{}").get("id") == 2:
            continue
        point = r["location_coordinates"] or {}
        slots = json.loads(r["timings"])
        yield record("oa-" + r["uid"], r["title_fr"], r["location_city"], r["location_postalcode"],
                     ", ".join(filter(None, [r["location_name"], r["location_address"]])),
                     point.get("lat"), point.get("lon"), r["canonicalurl"], r["keywords_fr"],
                     ((s["begin"], s["end"]) for s in slots), r["location_name"])


def paris():
    for r in export("paris"):
        point = r["lat_lon"] or {}
        slots = [pair.split("_") for pair in (r["occurrences"] or "").split(";") if pair.count("_") == 1]
        if not slots:
            slots = [[datetime.fromisoformat(r[k]).astimezone(PARIS).isoformat() for k in ("date_start", "date_end")]]
        if not re.fullmatch(r"\d{5}", r["address_zipcode"] or ""):
            continue
        yield record("paris-" + str(r["id"]), r["title"], r["address_city"], r["address_zipcode"],
                     ", ".join(filter(None, [r["address_name"], r["address_street"]])),
                     point.get("lat"), point.get("lon"), r["url"], r["qfap_tags"], slots, r["address_name"])


def tourism():
    resources = json.loads(get(TOURISM))["resources"]
    url = next(r["url"] for r in resources if r["title"] == "datatourisme-fma.csv")
    csv.field_size_limit(10000000)
    for r in csv.DictReader(io.StringIO(get(url).decode("utf-8-sig"))):
        postal, _, city = r["Code_postal_et_commune"].partition("#")
        uri = r["URI_ID_du_POI"]
        tags = [v.split("#")[-1] for v in r["Categories_de_POI"].split("|")]
        periods = [p.split("<->") for p in r["Periodes_regroupees"].split("|") if p.count("<->") == 1]
        yield record("dt-" + uri.rsplit("/", 1)[-1], r["Nom_du_POI"], city, postal,
                     r["Adresse_postale"], r["Latitude"], r["Longitude"], uri, tags, periods)


def races():
    for r in json.loads(get(RUN))["courses"]:
        yield record("run-" + str(r["id"]), r["nom"], r["commune"], r["code_postal"], "",
                     r["latitude"], r["longitude"], r["url"], "sport", [(r["date_debut"], r["date_fin"])])


def libre():
    regions = {"Hauts-de-France", "Pays de la Loire", "Nouvelle-Aquitaine", "Bretagne",
               "Auvergne-Rhône-Alpes", "Île-de-France", "Centre-Val de Loire", "Occitanie",
               "Grand Est", "Provence-Alpes-Côte d'Azur", "Bourgogne-Franche-Comté", "Normandie", "Corse"}
    for r in json.loads(get("https://www.agendadulibre.org/events.json")):
        if r["region"] not in regions:
            continue
        slot = tuple(datetime.fromisoformat(r[k]).astimezone(PARIS).isoformat() for k in ("start_time", "end_time"))
        yield record("adl-" + str(r["id"]), r["title"], r["city"], "", r["address"],
                     r["latitude"], r["longitude"], r["link"].removesuffix(".json"), r["tags"], [slot])


def nantes():
    base = "https://data.nantesmetropole.fr/api/explore/v2.1/catalog/datasets/244400404_agenda-evenements-nantes-metropole_v3"
    params = urlencode(dict(where="date >= date'2027-01-01' AND date < date'2028-01-01'",
                            select="id_manif,nom,ville,code_postal,adresse,latitude,longitude,lien_agenda,"
                                   "types_libelles,date,heure_debut,heure_fin,annule,reporte,lieu"))
    grouped = {}
    for r in json.loads(get(base + "/exports/json?" + params)):
        if r["annule"] == "oui" or r["reporte"] == "oui":
            continue
        key = str(r["id_manif"])
        _, slots = grouped.setdefault(key, (r, []))
        start, end = r["heure_debut"], r["heure_fin"]
        day = r["date"]
        if start and end and start <= end and all(re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", t) for t in (start, end)):
            slots.append((day + "T" + start, day + "T" + end))
        else:
            slots.append((day, day))
    for key, (r, slots) in grouped.items():
        yield record("nantes-" + key, r["nom"], r["ville"], r["code_postal"], r["adresse"],
                     r["latitude"], r["longitude"], r["lien_agenda"] or base + "/records?" + urlencode({"where": "id_manif=" + key}),
                     r["types_libelles"], slots, r["lieu"])


def ticketmaster(parallel=False):
    key = os.environ.get("TICKETMASTER_API_KEY")
    if not key:
        env = TARGET.parents[2] / ".env"
        if env.exists():
            for line in env.read_text().splitlines():
                if line.startswith("TICKETMASTER_API_KEY="):
                    key = line.split("=", 1)[1].strip().strip("\"'")
    if not key:
        raise RuntimeError("TICKETMASTER_API_KEY missing")

    throttle = Lock()

    def page(first, last, number):
        params = dict(apikey=key, countryCode="FR", locale="fr-fr,fr,*", size=200,
                      page=number, sort="date,asc", localStartDateTime=f"{first},{last}")
        url = "https://app.ticketmaster.com/discovery/v2/events.json?" + urlencode(params)
        for delay in (0.25, 2, 10):
            with throttle:
                time.sleep(delay)
            try:
                return json.loads(download(url))
            except Exception:
                # The request URL contains the credential. Never log the exception.
                pass
        raise RuntimeError(f"Ticketmaster failed for {first} to {last}, page {number}")

    def window(start, end):
        first = start.isoformat()
        last = (end - timedelta(seconds=1)).isoformat()
        data = page(first, last, 0)
        count = data["page"]["totalElements"]
        # Discovery only exposes the first 1,000 hits of each query.
        if count > 1000:
            seconds = int((end - start).total_seconds())
            if seconds <= 1:
                raise RuntimeError("Too many simultaneous Ticketmaster events")
            middle = start + timedelta(seconds=seconds // 2)
            yield from window(start, middle)
            yield from window(middle, end)
            return
        for number in range((count + 199) // 200):
            result = page(first, last, number) if number else data
            yield from result["_embedded"]["events"]

    segments = {"KZFzniwnSyZfZ7v7nJ": "concert", "KZFzniwnSyZfZ7v7nE": "sport",
                "KZFzniwnSyZfZ7v7na": "spectacle"}
    def collect():
        if not parallel:
            yield from window(datetime(2027, 1, 1), datetime(2028, 1, 1))
            return
        months = [datetime(2027, m, 1) for m in range(1, 13)] + [datetime(2028, 1, 1)]
        with ThreadPoolExecutor(max_workers=5) as pool:
            batches = pool.map(lambda pair: list(window(*pair)), zip(months, months[1:]))
            for batch in batches:
                yield from batch

    for e in collect():
        dates = e.get("dates", {})
        start = dates.get("start", {})
        day = start.get("localDate")
        if not day or dates.get("status", {}).get("code") in ("cancelled", "postponed"):
            continue
        venues = e.get("_embedded", {}).get("venues", [])
        if not venues:
            continue
        venue = venues[0]
        point = venue.get("location", {})
        tags = []
        for c in e.get("classifications", []):
            tags.append(segments.get(c.get("segment", {}).get("id"), ""))
            tags.extend(c.get(field, {}).get("name", "") for field in ("genre", "subGenre"))
        end = dates.get("end", {}).get("localDate") or day
        row = record("tm-" + e["id"], e["name"], venue.get("city", {}).get("name"),
                     venue.get("postalCode"), ", ".join(filter(None, [venue.get("name"),
                     venue.get("address", {}).get("line1")])), point.get("latitude"),
                     point.get("longitude"), e.get("url"), tags, [(day, end)], venue.get("name"))
        if row and start.get("localTime") and not start.get("timeTBA") and not start.get("noSpecificTime"):
            row["startTime"] = start["localTime"][:5]
        yield row


def main(target=TARGET, parallel=False):
    catalog, seen, links = {}, set(), set()
    for key, rows in [("tm", ticketmaster(parallel)), ("oa", agenda("oa")), ("idf", agenda("idf")), ("paris", paris()),
                      ("run", races()), ("dt", tourism()), ("adl", libre()), ("nantes", nantes())]:
        before = len(catalog)
        for e in rows:
            if not e or e["id"] in catalog:
                continue
            signature = (norm(e["name"]), norm(e["city"]), e["postalCode"], e.get("startTime"),
                         tuple((a[:16], b[:16]) for a, b in e["periods"]),
                         round(e["coords"]["lat"], 3), round(e["coords"]["lng"], 3))
            link = e["sourceUrl"].replace("openagenda.com/fr/", "openagenda.com/")
            if key == "tm":
                # A booking page can be shared by multiple performances.
                link = (link, e["startDate"], e.get("startTime"))
            if signature in seen or link in links:
                continue
            links.add(link)
            seen.add(signature)
            catalog[e["id"]] = e
        if key in ("tm", "oa", "dt") and len(catalog) == before:
            raise ValueError(f"No usable events from {key}")
        print(key, len(catalog) - before, flush=True)
    places = sorted(museums(), key=lambda e: (e["city"], e["name"]))
    if not places or not catalog:
        raise ValueError("Empty provider response")
    generated = datetime.now(timezone.utc).isoformat()
    index = {}
    temp = target.with_suffix(".tmp")
    with temp.open("wb") as out:
        out.write(('{"year":2027,"generatedAt":"' + generated + '","events":[\n').encode())
        for i, e in enumerate(sorted(catalog.values(), key=lambda v: (norm(v["city"]), v["startDate"], v["id"]))):
            if i:
                out.write(b",\n")
            city = norm(e["city"])
            span = index.setdefault(city, [out.tell(), 0])
            out.write(json.dumps(e, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode())
            span[1] = out.tell() - span[0]
        out.write(b'\n]}\n')
    target_index = target.with_name("eventIndex.json")
    new_index = target_index.with_suffix(".tmp")
    new_index.write_text(json.dumps(
        dict(generatedAt=generated, cities=index, museums=places), ensure_ascii=False, indent=2) + "\n")
    raw = temp.read_bytes()
    if len(json.loads(raw)["events"]) != len(catalog):
        raise ValueError("Invalid catalog")
    for city, (offset, length) in index.items():
        rows = json.loads(b"[" + raw[offset:offset+length] + b"]")
        if any(norm(row["city"]) != city for row in rows):
            raise ValueError("Invalid city index")
    backup = target.with_suffix(".previous")
    if target.exists():
        backup.unlink(missing_ok=True)
        os.link(target, backup)
    temp.replace(target)
    try:
        new_index.replace(target_index)
    except BaseException:
        if backup.exists():
            backup.replace(target)
        raise
    backup.unlink(missing_ok=True)
    print(len(catalog), "events", len(index), "cities")


if __name__ == "__main__":
    # Lock the script inode, so a manual and scheduled run cannot publish together.
    with Path(__file__).open() as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if "--daily" in sys.argv:
            now = datetime.now().astimezone()
            scheduled = now.replace(hour=5, minute=15, second=0, microsecond=0)
            if now < scheduled:
                scheduled -= timedelta(days=1)
            index_file = TARGET.with_name("eventIndex.json")
            if TARGET.exists() and index_file.exists():
                last = datetime.fromisoformat(json.loads(index_file.read_text())["generatedAt"])
                if last >= scheduled:
                    sys.exit(0)
        print(datetime.now(PARIS).isoformat(), "Starting 2027 sync", flush=True)
        main()
