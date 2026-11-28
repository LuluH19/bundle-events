import { execSync } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";

const sh = (cmd) => execSync(cmd, { encoding: "utf8" }).trim();
const out = (k, v) => {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
  else console.log(`${k}=${v}`);
};
const isAncestor = (a, b) => {
  try {
    execSync(`git merge-base --is-ancestor ${a} ${b}`, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

const SEMVER_TAG = /^v\d+\.\d+\.\d+$/;
const tag = process.env.TAG ?? "";

if (!SEMVER_TAG.test(tag)) {
  out("release", "false");
  console.log(`${tag} is not a vX.Y.Z tag — no release.`);
  process.exit(0);
}

sh("git fetch --quiet origin main");
if (!isAncestor(tag, "origin/main")) {
  out("release", "false");
  console.log(`${tag} is not on main — no release. Tag a commit that reached production.`);
  process.exit(0);
}

const previous =
  sh("git tag --list --sort=-v:refname")
    .split("\n")
    .map((t) => t.trim())
    .filter((t) => SEMVER_TAG.test(t) && t !== tag)
    .find((t) => isAncestor(t, tag)) ?? "";

const subject = sh(`git tag --list ${tag} --format="%(contents:subject)"`);
const message = sh(`git tag --list ${tag} --format="%(contents:body)"`).replace(/-----BEGIN PGP SIGNATURE-----[\s\S]*$/, "").trim();
const title = subject && subject !== sh(`git log -1 --format=%s ${tag}`) ? subject : tag;

const SEP = "\u0001";
const raw = sh(`git log ${previous ? `${previous}..${tag}` : tag} --no-merges --pretty=format:%s${SEP}%H`);
const CONV = /^(feat|fix|perf)(\(([^)]*)\))?!?:\s*(.+)$/i;
const SKIP_SCOPES = new Set(["tests", "test", "docs", "doc", "deps", "deps-dev", "ci", "env", "analytics"]);
const groups = { feat: [], fix: [], perf: [] };

for (const line of raw ? raw.split("\n") : []) {
  const m = line.split(SEP)[0].match(CONV);
  if (!m || SKIP_SCOPES.has((m[3] ?? "").toLowerCase())) continue;
  const text = m[4].trim();
  const clean = text.charAt(0).toUpperCase() + text.slice(1);
  const list = groups[m[1].toLowerCase()];
  if (!list.includes(clean)) list.push(clean);
}

const HEADINGS = { feat: "✨ Features", fix: "🐛 Fixes", perf: "⚡ Performance" };
let notes = message ? `${message}\n\n` : "";
for (const key of ["feat", "fix", "perf"]) {
  if (!groups[key].length) continue;
  notes += `## ${HEADINGS[key]}\n`;
  for (const item of groups[key]) notes += `- ${item}\n`;
  notes += "\n";
}
notes = notes.trim() || "Update.";
if (previous) notes += `\n\n**Compare:** ${previous}...${tag}`;

writeFileSync("release-notes.md", notes + "\n");
out("release", "true");
out("title", title.replace(/[\r\n]+/g, " "));
console.log(`Release ${tag} "${title}" since ${previous || "the start"}.`);
