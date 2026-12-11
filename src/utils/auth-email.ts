import { siteConfig } from "@/src/config/site";
import { authConfig } from "@/src/config/auth";
import { escapeHtml } from "@/src/utils/format";

const FONT = "Figtree,'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,Helvetica,Arial,sans-serif";

export type AuthEmailKind = "signup" | "exists" | "reset";

interface AuthEmailCopy {
  subject: string;
  preheader: string;
  title: string;
  intro: string;
  cta: string;
  expires: boolean;
  footer: string;
}

const COPY: Record<AuthEmailKind, AuthEmailCopy> = {
  signup: {
    subject: "Bienvenue sur Bundle Events : finalise ton inscription",
    preheader: "Confirme ton adresse et choisis ton mot de passe.",
    title: "Bienvenue à bord&nbsp;!",
    intro: "Ton adresse est presque confirmée. Clique sur le bouton pour choisir ton pseudo et ton mot de passe : ton compte sera prêt dans la foulée.",
    cta: "Finaliser mon inscription",
    expires: true,
    footer: "Tu n'as rien demandé&nbsp;? Ignore ce message&nbsp;: aucun compte ne s'ouvre sans ce lien.",
  },
  exists: {
    subject: "Tu as déjà un compte Bundle Events",
    preheader: "Connecte-toi avec ton e-mail et ton mot de passe.",
    title: "Te revoilà&nbsp;!",
    intro: "Quelqu'un (sans doute toi) a voulu créer un compte avec cette adresse, mais tu en as déjà un. Connecte-toi avec ton e-mail et ton mot de passe. Mot de passe oublié&nbsp;? Tu peux le changer depuis la page de connexion.",
    cta: "Me connecter",
    expires: false,
    footer: "Ce n'était pas toi&nbsp;? Ignore ce message&nbsp;: ton compte n'a pas changé.",
  },
  reset: {
    subject: "Choisis un nouveau mot de passe Bundle Events",
    preheader: "Ton lien pour changer de mot de passe.",
    title: "Nouveau mot de passe",
    intro: "Clique sur le bouton pour choisir un nouveau mot de passe. Tu seras connecté juste après.",
    cta: "Changer mon mot de passe",
    expires: true,
    footer: "Tu n'as rien demandé&nbsp;? Ignore ce message&nbsp;: ton mot de passe ne change pas sans ce lien.",
  },
};

function plain(html: string): string {
  return html.replace(/&nbsp;/g, " ").replace(/&rarr;/g, "→");
}

export function authEmailSubject(kind: AuthEmailKind): string {
  return COPY[kind].subject;
}

export function authEmailText(kind: AuthEmailKind, link: string): string {
  const c = COPY[kind];
  return [
    plain(c.title),
    "",
    plain(c.intro),
    link,
    "",
    ...(c.expires ? [`Ce lien est valable ${authConfig.linkValidityLabel} et ne sert qu'une fois.`] : []),
    plain(c.footer),
    "",
    "Bundle Events — Tu veux aller à un évènement ? On t'organise le déplacement.",
  ].join("\n");
}

export function authEmailHtml(kind: AuthEmailKind, siteUrl: string, link: string): string {
  const c = COPY[kind];
  const site = escapeHtml(siteUrl.replace(/\/$/, ""));
  const href = escapeHtml(link);
  const validity = c.expires ? `Ce lien est valable ${authConfig.linkValidityLabel} et ne sert qu'une fois. ` : "";

  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Bundle Events</title></head>
<body style="margin:0;padding:0;background:#f5f6fa">
<div style="display:none;max-height:0;overflow:hidden">${c.preheader}</div>
<div style="margin:0;padding:32px 16px;background:#f5f6fa;font-family:${FONT};-webkit-font-smoothing:antialiased">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:560px;max-width:100%;border-collapse:separate;background:#ffffff;border:1px solid #e3e4ee;border-radius:24px;overflow:hidden">
        <tr><td bgcolor="#16153a" style="background:#16153a;padding:32px 40px 36px">
          <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>
            <td style="vertical-align:middle"><img src="${siteConfig.emailLogoUrl}" width="40" height="40" alt="" style="display:block;border-radius:10px"></td>
            <td style="vertical-align:middle;padding-left:12px;font-size:18px;font-weight:800;color:#ffffff;letter-spacing:-0.01em">Bundle Events</td>
          </tr></table>
          <h1 style="margin:28px 0 0;font-size:32px;line-height:1.1;font-weight:800;letter-spacing:-0.02em;color:#ffffff">${c.title}</h1>
        </td></tr>
        <tr><td bgcolor="#d23f24" style="background:#d23f24;height:4px;line-height:4px;font-size:0">&nbsp;</td></tr>
        <tr><td style="padding:32px 40px 36px">
          <p style="margin:0 0 28px;font-size:16px;line-height:1.6;color:#45465f">${c.intro}</p>
          <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
            <tr><td bgcolor="#d23f24" style="border-radius:12px">
              <a href="${href}" target="_blank" style="display:inline-block;padding:15px 30px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px">${c.cta}&nbsp;&rarr;</a>
            </td></tr>
          </table>
          <p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#5a5b78">${validity}Si le bouton ne marche pas, copie ce lien dans ton navigateur&nbsp;:<br>
            <a href="${href}" target="_blank" style="color:#a8321a;word-break:break-all;text-decoration:none">${href}</a>
          </p>
        </td></tr>
        <tr><td style="padding:20px 40px 28px;border-top:1px solid #e3e4ee">
          <p style="margin:0;font-size:12px;line-height:1.6;color:#5a5b78">
            ${c.footer}<br>
            <strong style="color:#16153a">Bundle&nbsp;Events</strong> — Tu veux aller à un évènement&nbsp;? On t'organise le déplacement. · <a href="${site}/confidentialite" target="_blank" style="color:#5a5b78">Confidentialité</a>
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</div>
</body></html>`;
}
