import type { NextRequest } from "next/server";
import { adminConfig } from "@/src/config";
import { reply } from "@/src/lib/auth-route";
import { requireAdminWrite } from "@/src/lib/admin-route";
import { uploadNewsImage } from "@/src/lib/news-images";
import { readImageMeta } from "@/src/utils/image-meta";

export const dynamic = "force-dynamic";

// Multipart overhead on top of the file itself.
const FORM_SLACK = 64 * 1024;

export async function POST(request: NextRequest) {
  const gate = await requireAdminWrite(request, adminConfig.newsImageUploadsPerUser, "news-images");
  if (!gate.ok) return gate.response;

  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > adminConfig.newsImageMaxBytes + FORM_SLACK) return reply({ error: "too_large" }, 413);

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return reply({ error: "invalid" }, 400);
  }
  if (!(file instanceof File)) return reply({ error: "invalid" }, 400);
  if (file.size > adminConfig.newsImageMaxBytes) return reply({ error: "too_large" }, 413);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const meta = readImageMeta(bytes);
  if (!meta) return reply({ error: "invalid_image" }, 400);
  if (meta.width * meta.height > adminConfig.newsImageMaxPixels) return reply({ error: "too_large" }, 413);

  const uploaded = await uploadNewsImage(bytes, meta);
  if (!uploaded) return reply({ error: "failed" }, 500);
  return reply({ src: uploaded.src, width: meta.width, height: meta.height }, 201);
}
