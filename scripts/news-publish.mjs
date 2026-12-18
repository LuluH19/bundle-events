// Publishes (or schedules) news articles from JSON files through the admin API of a running site.
// It signs in with an admin account, then posts each article to /api/admin/news, like the admin form does.
//
//   npm run news:publish -- <fichier.json | dossier> [...] [options]
//
// Options
//   --check              only sign in and check that the account is an admin
//   --dry-run            read and check the files, print what would be sent, send nothing
//   --update             when a slug already exists, replace it (PUT) instead of failing
//   --start AAAA-MM-JJ   publication date of the first article (default: the date in each file)
//   --per-day N          how many articles go out each day from --start (default 2)
//   --site URL           site to publish on (default NEWS_SITE_URL or https://bundleevent.me)
//
// An article is visible from its `publishedAt` day (Paris time); a later date schedules it.
// Credentials come from NEWS_ADMIN_EMAIL and NEWS_ADMIN_PASSWORD (environment, .env.local, or ~/.bundle-news.env).
// The password is never printed. The server stays the authority: it validates every article again.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_SITE = "https://bundleevent.me";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** KEY=value lines; real environment variables win over files. */
function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith("#")) continue;
    const value = m[2].replace(/^(["'])(.*)\1$/, "$2");
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}

export function parseArgs(argv) {
  const opts = { paths: [], check: false, dryRun: false, update: false, start: "", perDay: 2, site: "" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--check") opts.check = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--update") opts.update = true;
    else if (a === "--start") opts.start = argv[++i] ?? "";
    else if (a === "--per-day") opts.perDay = Number(argv[++i]);
    else if (a === "--site") opts.site = argv[++i] ?? "";
    else if (a.startsWith("--")) fail(`Option inconnue : ${a}`);
    else opts.paths.push(a);
  }
  return opts;
}

export function addDays(iso, days) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Article i goes out `floor(i / perDay)` days after `start`. */
export function scheduleDates(count, start, perDay) {
  return Array.from({ length: count }, (_, i) => addDays(start, Math.floor(i / perDay)));
}

/** Quick local check, the same rules as parseNewsArticle; returns the problems found. */
export function problems(a) {
  const out = [];
  if (!a || typeof a !== "object") return ["JSON invalide"];
  if (typeof a.slug !== "string" || !SLUG.test(a.slug) || a.slug.length > 80) out.push("slug invalide");
  if (typeof a.title !== "string" || !a.title.trim() || a.title.length > 70) out.push("titre absent ou de plus de 70 caractères");
  if (typeof a.description !== "string" || a.description.length < 110 || a.description.length > 160) out.push("description hors de 110 à 160 caractères");
  if (typeof a.publishedAt !== "string" || !ISO_DATE.test(a.publishedAt)) out.push("publishedAt au format AAAA-MM-JJ");
  if (!Array.isArray(a.blocks) || !a.blocks.some((b) => b?.type === "h2")) out.push("au moins un intertitre h2");
  if (!Array.isArray(a.sources) || a.sources.length < 2 || a.sources.some((s) => !String(s?.url ?? "").startsWith("https://"))) out.push("au moins deux sources en https");
  return out;
}

function collectFiles(paths) {
  const files = [];
  for (const p of paths) {
    if (!existsSync(p)) fail(`Introuvable : ${p}`);
    if (statSync(p).isDirectory()) {
      for (const f of readdirSync(p).sort()) if (f.endsWith(".json")) files.push(join(p, f));
    } else files.push(p);
  }
  return files;
}

async function signIn(site, email, password) {
  const origin = new URL(site).origin;
  const res = await fetch(`${origin}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ email, password, remember: false }),
  });
  if (!res.ok) fail(`Connexion refusée (${res.status}). Vérifie NEWS_ADMIN_EMAIL et NEWS_ADMIN_PASSWORD.`);
  const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  if (!cookie) fail("Connexion sans cookie de session.");
  const session = await (await fetch(`${origin}/api/auth/session`, { headers: { Cookie: cookie }, cache: "no-store" })).json();
  if (!session.user?.isAdmin) fail("Ce compte n'est pas admin.");
  return { origin, cookie };
}

async function send(auth, method, path, article) {
  const res = await fetch(`${auth.origin}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Origin: auth.origin, Cookie: auth.cookie },
    body: JSON.stringify(article),
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, error: body.error, message: body.message };
}

async function main() {
  loadEnvFile(".env.local");
  loadEnvFile(join(homedir(), ".bundle-news.env"));
  const opts = parseArgs(process.argv.slice(2));
  const site = opts.site || process.env.NEWS_SITE_URL || DEFAULT_SITE;
  if (!opts.check && opts.paths.length === 0) fail("Usage : npm run news:publish -- <fichier.json | dossier> [--dry-run] [--start AAAA-MM-JJ --per-day N] [--update] [--check]");
  if (opts.start && !ISO_DATE.test(opts.start)) fail("--start attend AAAA-MM-JJ");
  if (!Number.isInteger(opts.perDay) || opts.perDay < 1) fail("--per-day attend un entier d'au moins 1");

  const files = collectFiles(opts.paths);
  const articles = files.map((f) => {
    try {
      return { file: f, article: JSON.parse(readFileSync(f, "utf8")) };
    } catch {
      return fail(`${f} : JSON invalide`);
    }
  });
  if (opts.start) {
    const dates = scheduleDates(articles.length, opts.start, opts.perDay);
    articles.forEach((x, i) => (x.article.publishedAt = dates[i]));
  }
  let bad = 0;
  for (const { file, article } of articles) {
    const p = problems(article);
    if (p.length) {
      bad++;
      console.error(`✗ ${file} : ${p.join(" ; ")}`);
    }
  }
  if (bad) fail(`${bad} article(s) à corriger, rien n'a été envoyé.`);

  if (opts.dryRun) {
    for (const { article } of articles) console.log(`· ${article.publishedAt}  ${article.slug}`);
    console.log(`Essai à blanc : ${articles.length} article(s) prêts pour ${site}, rien envoyé.`);
    return;
  }

  const email = process.env.NEWS_ADMIN_EMAIL;
  const password = process.env.NEWS_ADMIN_PASSWORD;
  if (!email || !password) fail("NEWS_ADMIN_EMAIL et NEWS_ADMIN_PASSWORD sont requis (environnement, .env.local ou ~/.bundle-news.env).");
  const auth = await signIn(site, email, password);
  if (opts.check) {
    console.log(`Connexion admin réussie sur ${auth.origin}.`);
    return;
  }

  let failed = 0;
  for (const { article } of articles) {
    let r = await send(auth, "POST", "/api/admin/news", article);
    if (r.status === 409 && opts.update) r = await send(auth, "PUT", `/api/admin/news/${encodeURIComponent(article.slug)}`, article);
    if (r.status === 201 || r.status === 200) console.log(`✓ ${article.publishedAt}  ${article.slug}`);
    else {
      failed++;
      console.error(`✗ ${article.slug} : ${r.status} ${r.error ?? ""} ${r.message ?? ""}`.trim());
    }
  }
  if (failed) process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) await main();
