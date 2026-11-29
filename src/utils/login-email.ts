import { siteConfig } from "@/src/config/site";
import { authConfig } from "@/src/config/auth";

const FONT = "Figtree,'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,Helvetica,Arial,sans-serif";

export function loginEmailSubject(isNew: boolean): string {
  return isNew ? "Bienvenue sur Bundle Events : confirme ton adresse" : "Ton lien de connexion à Bundle Events";
}

export function loginEmailText(link: string, isNew: boolean): string {
  return [
    isNew ? "Bienvenue sur Bundle Events !" : "Te revoilà sur Bundle Events.",
    "",
    isNew
      ? "Confirme ton adresse pour créer ton compte et retrouver tous tes voyages :"
      : "Ouvre ce lien pour te connecter et retrouver tous tes voyages :",
    link,
    "",
    `Ce lien est valable ${authConfig.linkValidityLabel} et ne sert qu'une fois.`,
    "Tu n'as rien demandé ? Ignore ce message : aucun compte ne s'ouvre sans clic sur ce lien.",
    "",
    "Bundle Events — Tu as ton billet ? On s'occupe du reste.",
  ].join("\n");
}

export function loginEmailHtml(siteUrl: string, link: string, isNew: boolean): string {
  const site = escapeHtml(siteUrl.replace(/\/$/, ""));
  const href = escapeHtml(link);
  const title = isNew ? "Bienvenue à bord&nbsp;!" : "Te revoilà&nbsp;!";
  const intro = isNew
    ? "Confirme ton adresse pour créer ton compte. Tes voyages sont enregistrés et tu les retrouves sur tous tes appareils."
    : "Clique sur le bouton pour te connecter et retrouver tous tes voyages.";
  const cta = isNew ? "Confirmer mon adresse" : "Me connecter";
  const preheader = isNew
    ? "Confirme ton adresse pour créer ton compte."
    : `Ton lien de connexion, valable ${authConfig.linkValidityLabel}.`;

  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Bundle Events</title></head>
<body style="margin:0;padding:0;background:#f5f6fa">
<div style="display:none;max-height:0;overflow:hidden">${preheader}</div>
<div style="margin:0;padding:32px 16px;background:#f5f6fa;font-family:${FONT};-webkit-font-smoothing:antialiased">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:560px;max-width:100%;border-collapse:separate;background:#ffffff;border:1px solid #e3e4ee;border-radius:24px;overflow:hidden">
        <tr><td bgcolor="#16153a" style="background:#16153a;padding:32px 40px 36px">
          <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>
            <td style="vertical-align:middle"><img src="${siteConfig.emailLogoUrl}" width="40" height="40" alt="" style="display:block;border-radius:10px"></td>
            <td style="vertical-align:middle;padding-left:12px;font-size:18px;font-weight:800;color:#ffffff;letter-spacing:-0.01em">Bundle Events</td>
          </tr></table>
          <h1 style="margin:28px 0 0;font-size:32px;line-height:1.1;font-weight:800;letter-spacing:-0.02em;color:#ffffff">${title}</h1>
        </td></tr>
        <tr><td bgcolor="#d23f24" style="background:#d23f24;height:4px;line-height:4px;font-size:0">&nbsp;</td></tr>
        <tr><td style="padding:32px 40px 36px">
          <p style="margin:0 0 28px;font-size:16px;line-height:1.6;color:#45465f">${intro}</p>
          <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
            <tr><td bgcolor="#d23f24" style="border-radius:12px">
              <a href="${href}" target="_blank" style="display:inline-block;padding:15px 30px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px">${cta}&nbsp;&rarr;</a>
            </td></tr>
          </table>
          <p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#5a5b78">Ce lien est valable ${authConfig.linkValidityLabel} et ne sert qu'une fois. Si le bouton ne marche pas, copie ce lien dans ton navigateur&nbsp;:<br>
            <a href="${href}" target="_blank" style="color:#a8321a;word-break:break-all;text-decoration:none">${href}</a>
          </p>
        </td></tr>
        <tr><td style="padding:20px 40px 28px;border-top:1px solid #e3e4ee">
          <p style="margin:0;font-size:12px;line-height:1.6;color:#5a5b78">
            Tu n'as rien demandé&nbsp;? Ignore ce message&nbsp;: aucun compte ne s'ouvre sans clic sur ce lien.<br>
            <strong style="color:#16153a">Bundle&nbsp;Events</strong> — Tu as ton billet&nbsp;? On s'occupe du reste. · <a href="${site}/confidentialite" target="_blank" style="color:#5a5b78">Confidentialité</a>
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</div>
</body></html>`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
