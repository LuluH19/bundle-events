// Grants or revokes admin rights (app_metadata.role = "admin"), or creates the admin account.
// Needs SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY, read from .env / .env.local by `npm run admin`.
//
//   npm run admin -- grant <email>    give admin rights; creates the account (asks for a password) if it does not exist
//   npm run admin -- revoke <email>   remove admin rights
//   npm run admin -- list             list the admins
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";

const ROLE = "admin";
const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const [command, rawEmail] = process.argv.slice(2);

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!url || !key) fail("SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis (dans .env ou .env.local).");
if (!["grant", "revoke", "list"].includes(command)) {
  fail("Usage : npm run admin -- grant <email> | revoke <email> | list");
}

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function allUsers() {
  const users = [];
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) fail(`Lecture des comptes impossible : ${error.message}`);
    users.push(...data.users);
    if (data.users.length < 1000) return users;
  }
}

function ask(question, { hidden = false } = {}) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) {
    rl._writeToOutput = (s) => {
      if (s.startsWith(question)) rl.output.write(question);
      else if (s.includes("\n") || s.includes("\r")) rl.output.write("\n");
    };
  }
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    }),
  );
}

// Same spirit as src/utils/password.ts, a bit stricter for an admin account.
function weakPassword(pw, email) {
  if (pw.length < 12) return "12 caractères minimum";
  if (new TextEncoder().encode(pw).length > 72) return "72 octets maximum";
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw) || !/[^A-Za-z0-9]/.test(pw)) {
    return "il faut une minuscule, une majuscule, un chiffre et un caractère spécial";
  }
  const local = email.split("@")[0];
  if (local.length >= 3 && pw.toLowerCase().includes(local)) return "ne doit pas contenir le début de l'e-mail";
  return null;
}

async function createAdmin(email) {
  console.log(`Aucun compte pour ${email} : création du compte admin.`);
  const pseudo = (await ask("Pseudo (3 à 24 caractères, Entrée pour aucun) : ")).trim();
  const password = await ask("Mot de passe : ", { hidden: true });
  const problem = weakPassword(password, email);
  if (problem) fail(`Mot de passe refusé : ${problem}.`);
  if ((await ask("Confirmer le mot de passe : ", { hidden: true })) !== password) fail("Les mots de passe ne correspondent pas.");

  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: pseudo ? { pseudo } : {},
    app_metadata: { role: ROLE, password_set: true },
  });
  if (error) fail(`Création impossible : ${error.message}`);
  console.log(`Compte admin créé (${data.user.id}). Connecte-toi sur /connexion puis ouvre /admin/actualites.`);
}

async function setRole(user, role) {
  const { error } = await supabase.auth.admin.updateUserById(user.id, { app_metadata: { ...user.app_metadata, role } });
  if (error) fail(`Mise à jour impossible : ${error.message}`);
}

if (command === "list") {
  const admins = (await allUsers()).filter((u) => u.app_metadata?.role === ROLE);
  if (admins.length === 0) console.log("Aucun admin.");
  for (const u of admins) console.log(`${u.email}  (${u.id})`);
  process.exit(0);
}

const email = rawEmail?.trim().toLowerCase();
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("Donne une adresse e-mail valide.");
const user = (await allUsers()).find((u) => u.email?.toLowerCase() === email);

if (command === "grant") {
  if (!user) await createAdmin(email);
  else if (user.app_metadata?.role === ROLE) console.log(`${email} est déjà admin.`);
  else {
    await setRole(user, ROLE);
    console.log(`${email} est maintenant admin. Le lien « Administration » apparaît dans son menu de compte.`);
  }
} else {
  if (!user) fail(`Aucun compte pour ${email}.`);
  // app_metadata is merged on update: null clears the role.
  await setRole(user, null);
  console.log(`${email} n'est plus admin.`);
}
