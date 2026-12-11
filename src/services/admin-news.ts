import type { NewsArticle } from "@/src/types";

const ERRORS: Record<string, string> = {
  exists: "Un article porte déjà ce slug. Change le titre ou le slug.",
  not_found: "Cet article n'existe plus.",
  read_only: "Cet article est un fichier du dépôt : il se modifie par une pull request.",
  slug_mismatch: "Le slug d'un article publié ne peut pas changer.",
  too_large: "Trop lourd : l'article ou l'image dépasse la taille autorisée.",
  invalid_image: "Ce fichier n'est pas une image JPEG, PNG ou WebP valide.",
  too_many: "Trop d'enregistrements d'affilée. Réessaie dans quelques minutes.",
  forbidden: "Tu n'as pas les droits d'administration, ou ta session a expiré. Reconnecte-toi.",
  unavailable: "Les comptes ne sont pas disponibles pour le moment.",
};

async function send(method: "POST" | "PUT" | "DELETE", path: string, article?: NewsArticle): Promise<void> {
  const res = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(article ? { body: JSON.stringify(article) } : {}),
  });
  if (res.ok) return;
  const json = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
  if (json?.error === "invalid_article" && json.message) throw new Error(json.message);
  throw new Error(ERRORS[json?.error ?? ""] ?? "L'enregistrement a échoué. Réessaie dans un instant.");
}

export function publishNews(article: NewsArticle): Promise<void> {
  return send("POST", "/api/admin/news", article);
}

export function saveNews(article: NewsArticle): Promise<void> {
  return send("PUT", `/api/admin/news/${encodeURIComponent(article.slug)}`, article);
}

export function removeNews(slug: string): Promise<void> {
  return send("DELETE", `/api/admin/news/${encodeURIComponent(slug)}`);
}

export interface UploadedImage {
  src: string;
  width: number;
  height: number;
}

export async function uploadNewsImage(file: Blob): Promise<UploadedImage> {
  const form = new FormData();
  form.append("file", file, "image");
  const res = await fetch("/api/admin/news/images", { method: "POST", body: form });
  const json = (await res.json().catch(() => null)) as (Partial<UploadedImage> & { error?: string }) | null;
  if (res.ok && json?.src && json.width && json.height) return { src: json.src, width: json.width, height: json.height };
  throw new Error(ERRORS[json?.error ?? ""] ?? "L'envoi de l'image a échoué. Réessaie dans un instant.");
}
