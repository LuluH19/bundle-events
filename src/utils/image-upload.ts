/**
 * Browser side: shrinks a photo before upload so it fits the route limit (Vercel refuses bodies over 4.5 MB).
 * A JPEG, PNG or WebP already small enough is sent as is; anything else (large photo, HEIC on Safari…) is
 * redrawn as JPEG on a white background, at most `maxSide` pixels on its longest side.
 */
export async function prepareImageForUpload(file: File, maxBytes: number, maxSide: number): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Ce fichier n'est pas une image lisible. Utilise un JPEG, un PNG ou un WebP.");
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const kept = ["image/jpeg", "image/png", "image/webp"].includes(file.type);
  if (kept && scale === 1 && file.size <= maxBytes) {
    bitmap.close();
    return file;
  }

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Ton navigateur ne peut pas préparer cette image.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  for (const quality of [0.86, 0.75, 0.6]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= maxBytes) return blob;
  }
  throw new Error("Image trop lourde, même compressée.");
}
