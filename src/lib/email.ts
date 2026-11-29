import { supabaseConfig } from "@/src/config";
import type { BundleSnapshot } from "@/src/types";
import { buildTripRecap, recapEmailHtml, recapEmailSubject, recapEmailText } from "@/src/utils/trip-recap-email";

export interface BundleLinkEmail {
  to: string;
  bundleId: string;
  link: string;
  sent: boolean;
  failed: boolean;
}

export async function sendBundleLinkEmail(to: string, bundleId: string, snapshot: BundleSnapshot): Promise<BundleLinkEmail> {
  const recap = buildTripRecap(snapshot, supabaseConfig.siteUrl, bundleId);
  const link = recap.tripLink;
  const from = parseFrom();

  if (!process.env.BREVO_API_KEY) {
    console.log(`[email:stub] Trip recap for bundle ${bundleId} → ${link}
(Set BREVO_API_KEY + EMAIL_FROM to send this by email.)`);
    return { to, bundleId, link, sent: false, failed: false };
  }

  const sent = await sendViaBrevo(to, recapEmailSubject(recap), recapEmailHtml(recap), from, recapEmailText(recap));
  if (!sent) console.error(`[email] Trip recap for bundle ${bundleId} not sent`);
  return { to, bundleId, link, sent, failed: !sent };
}

interface Sender {
  name: string;
  email: string;
}

function parseFrom(): Sender {
  const raw = (process.env.EMAIL_FROM || "no-reply@bundle-events.app")
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .trim();
  const fallbackName = process.env.EMAIL_FROM_NAME || "Bundle Events";
  const bracket = raw.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  if (bracket) return { name: bracket[1] || fallbackName, email: bracket[2].trim() };
  const emailMatch = raw.match(/[^\s<>]+@[^\s<>]+\.[^\s<>]+/);
  if (emailMatch) {
    const email = emailMatch[0];
    const name = raw.replace(email, "").replace(/[<>]/g, "").trim();
    return { name: name || fallbackName, email };
  }
  return { name: fallbackName, email: raw };
}

export function emailConfig() {
  return { brevoConfigured: !!process.env.BREVO_API_KEY, from: parseFrom() };
}

export async function sendTestEmail(to: string): Promise<{ ok: boolean; status: number; body: string }> {
  if (!process.env.BREVO_API_KEY) return { ok: false, status: 0, body: "BREVO_API_KEY not set" };
  const from = parseFrom();
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": process.env.BREVO_API_KEY,
      "Content-Type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: from,
      to: [{ email: to }],
      subject: "BundleEvent — health-check",
      htmlContent: "<p>health-check</p>",
    }),
  });
  return { ok: res.ok, status: res.status, body: await res.text() };
}

async function sendViaBrevo(to: string, subject: string, html: string, from: Sender, textContent?: string): Promise<boolean> {
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": process.env.BREVO_API_KEY as string,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ sender: from, to: [{ email: to }], subject, htmlContent: html, ...(textContent ? { textContent } : {}) }),
    });
    if (!res.ok) {
      console.error(`[email] Brevo refused (${res.status}): ${await res.text()}`);
      return false;
    }
    return true;
  } catch (err) {
    console.error("[email] Brevo request failed:", err);
    return false;
  }
}
