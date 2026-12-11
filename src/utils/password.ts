import { authConfig } from "@/src/config/auth";

export type PasswordRuleId = "length" | "lower" | "upper" | "digit" | "symbol" | "personal" | "common";

export interface PasswordRule {
  id: PasswordRuleId;
  label: string;
}

export const PASSWORD_RULES: PasswordRule[] = [
  { id: "length", label: `${authConfig.passwordMinLength} caractères minimum` },
  { id: "lower", label: "Une minuscule" },
  { id: "upper", label: "Une majuscule" },
  { id: "digit", label: "Un chiffre" },
  { id: "symbol", label: "Un caractère spécial (!, ?, #, @…)" },
  { id: "personal", label: "Ni ton pseudo ni ton e-mail" },
  { id: "common", label: "Pas un mot de passe trop courant" },
];

const COMMON = [
  "password",
  "motdepasse",
  "azerty",
  "qwerty",
  "123456",
  "12345678",
  "123456789",
  "1234567890",
  "abcdef",
  "soleil",
  "bonjour",
  "bundleevent",
  "bundleevents",
  "concert",
  "festival",
  "iloveyou",
  "admin",
  "welcome",
  "loulou",
  "doudou",
];

function simplify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function isCommon(password: string): boolean {
  const core = simplify(password).replace(/\d+$/, "").replace(/^\d+/, "");
  if (!core) return true;
  return COMMON.some((w) => core === w || (core.startsWith(w) && core.length - w.length <= 2));
}

function containsPersonal(password: string, email?: string | null, pseudo?: string | null): boolean {
  const pw = simplify(password);
  const parts = [email?.split("@")[0], pseudo].map((p) => simplify(p ?? "")).filter((p) => p.length >= 3);
  return parts.some((p) => pw.includes(p));
}

export function passwordByteLength(password: string): number {
  return new TextEncoder().encode(password).length;
}

export function checkPassword(password: string, context: { email?: string | null; pseudo?: string | null } = {}): Record<PasswordRuleId, boolean> {
  return {
    length: password.length >= authConfig.passwordMinLength && passwordByteLength(password) <= authConfig.passwordMaxLength,
    lower: /\p{Ll}/u.test(password),
    upper: /\p{Lu}/u.test(password),
    digit: /\d/.test(password),
    symbol: /[^\p{L}\p{N}\s]/u.test(password),
    personal: !password || !containsPersonal(password, context.email, context.pseudo),
    common: !!password && !isCommon(password),
  };
}

export function isStrongPassword(password: unknown, context: { email?: string | null; pseudo?: string | null } = {}): password is string {
  if (typeof password !== "string") return false;
  return Object.values(checkPassword(password, context)).every(Boolean);
}

export function isSamePassword(current: unknown, next: unknown): boolean {
  return typeof current === "string" && typeof next === "string" && current.length > 0 && current === next;
}

export function passwordScore(password: string, context: { email?: string | null; pseudo?: string | null } = {}): number {
  if (!password) return 0;
  const passed = Object.values(checkPassword(password, context)).filter(Boolean).length;
  const all = passed === PASSWORD_RULES.length;
  if (all && password.length >= 16) return 4;
  if (all) return 3;
  return passed >= 5 ? 2 : 1;
}

export const PASSWORD_SCORE_LABEL = ["", "Trop faible", "Moyen", "Solide", "Très solide"];
