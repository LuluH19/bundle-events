"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { adminConfig } from "@/src/config/admin";
import { Field, FormError, INPUT_CLASS } from "@/src/components/auth/fields";
import { uploadNewsImage } from "@/src/services/admin-news";
import { prepareImageForUpload } from "@/src/utils/image-upload";
import { NEWS_IMAGE_ALT_MAX, NEWS_IMAGE_CAPTION_MAX, NEWS_IMAGE_CREDIT_MAX } from "@/src/utils/news";
import type { ImageDraft } from "@/src/utils/news-draft";

const LINK_BTN = "text-[13px] font-semibold underline hover:text-billet disabled:opacity-40";

interface Props {
  id: string;
  value: ImageDraft | null;
  onChange: (next: ImageDraft | null) => void;
  /** Shown in the empty drop zone. */
  hint?: string;
}

export function ImageField({ id, value, onChange, hint }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  const upload = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      const blob = await prepareImageForUpload(file, adminConfig.newsImageMaxBytes, adminConfig.newsImageMaxSide);
      const up = await uploadNewsImage(blob);
      onChange({ alt: value?.alt ?? "", caption: value?.caption ?? "", credit: value?.credit ?? "", ...up });
    } catch (err) {
      setError(err instanceof Error ? err.message : "L'envoi de l'image a échoué.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const set = (patch: Partial<ImageDraft>) => value && onChange({ ...value, ...patch });

  return (
    <div className="grid gap-3">
      <input
        ref={input}
        id={`${id}-file`}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        className="sr-only"
        onChange={(e) => upload(e.target.files?.[0])}
      />

      {value ? (
        <div className="grid gap-3">
          <Image
            src={value.src}
            alt=""
            width={value.width}
            height={value.height}
            sizes="(min-width: 768px) 640px, 100vw"
            className="max-h-[360px] w-full rounded-xl bg-mist object-contain"
          />
          <div className="flex flex-wrap items-center gap-4 text-ink">
            <span className="text-[12px] text-slate-500">
              {value.width} × {value.height} px
            </span>
            <button type="button" disabled={busy} className={LINK_BTN} onClick={() => input.current?.click()}>
              {busy ? "Envoi…" : "Remplacer"}
            </button>
            <button type="button" disabled={busy} className={`${LINK_BTN} text-ember-ink`} onClick={() => onChange(null)}>
              Retirer
            </button>
          </div>
          <Field
            label="Texte alternatif (obligatoire)"
            htmlFor={`${id}-alt`}
            hint={<span className="text-[12px] text-slate-500">Décris l&apos;image pour les lecteurs d&apos;écran et Google.</span>}
          >
            <input id={`${id}-alt`} value={value.alt} maxLength={NEWS_IMAGE_ALT_MAX} onChange={(e) => set({ alt: e.target.value })} className={INPUT_CLASS} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Légende (facultative)" htmlFor={`${id}-caption`}>
              <input
                id={`${id}-caption`}
                value={value.caption}
                maxLength={NEWS_IMAGE_CAPTION_MAX}
                onChange={(e) => set({ caption: e.target.value })}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="Crédit photo (facultatif)" htmlFor={`${id}-credit`}>
              <input
                id={`${id}-credit`}
                value={value.credit}
                maxLength={NEWS_IMAGE_CREDIT_MAX}
                onChange={(e) => set({ credit: e.target.value })}
                placeholder="Nom du photographe, Unsplash…"
                className={INPUT_CLASS}
              />
            </Field>
          </div>
        </div>
      ) : (
        <label
          htmlFor={`${id}-file`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            upload(e.dataTransfer.files?.[0]);
          }}
          className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
            dragging ? "border-ink bg-mist" : "border-line bg-white hover:border-ink/40"
          }`}
        >
          <span className="text-[15px] font-semibold text-ink">{busy ? "Envoi de l'image…" : "Choisir ou déposer une image"}</span>
          <span className="text-[12px] text-slate-500">{hint ?? "JPEG, PNG ou WebP. Les grandes photos sont réduites automatiquement."}</span>
        </label>
      )}

      <FormError message={error} />
    </div>
  );
}
