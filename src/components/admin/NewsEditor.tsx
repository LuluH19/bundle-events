"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { adminConfig } from "@/src/config/admin";
import { Button, IconChevron, IconClose } from "@/src/components/ui";
import { Field, FormError, INPUT_CLASS } from "@/src/components/auth/fields";
import { ImageField } from "@/src/components/admin/ImageField";
import { publishNews, saveNews } from "@/src/services/admin-news";
import type { NewsArticle } from "@/src/types";
import {
  NEWS_DESCRIPTION_MAX,
  NEWS_DESCRIPTION_MIN,
  NEWS_PATH,
  NEWS_SLUG_MAX,
  NEWS_TITLE_MAX,
  parseNewsArticle,
  slugifyNewsTitle,
} from "@/src/utils/news";
import {
  articleFromDraft,
  draftFromArticle,
  emptyBlock,
  emptySource,
  newDraft,
  type BlockDraft,
  type NewsDraft,
  type SourceDraft,
} from "@/src/utils/news-draft";

const BLOCK_LABEL: Record<BlockDraft["type"], string> = { h2: "Intertitre", p: "Paragraphe", ul: "Liste", img: "Image" };
const SMALL_BTN =
  "flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-page hover:text-ink disabled:opacity-30 disabled:pointer-events-none";
const TEXTAREA_CLASS = `${INPUT_CLASS} min-h-[96px] resize-y leading-relaxed`;

function Counter({ length, min, max }: { length: number; min?: number; max: number }) {
  const ok = length <= max && (min === undefined || length >= min);
  return (
    <span className={`text-[12px] font-semibold ${ok ? "text-ok" : "text-ember-ink"}`}>
      {length} {min !== undefined ? `/ ${min} à ${max}` : `/ ${max}`} caractères
    </span>
  );
}

function Card({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-5 ring-1 ring-line md:p-6">
      <h2 className="font-display text-[20px] font-extrabold leading-tight text-ink">{title}</h2>
      {lead && <p className="mt-1 text-[14px] leading-relaxed text-slate-500">{lead}</p>}
      <div className="mt-5 grid gap-4">{children}</div>
    </section>
  );
}

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

interface Props {
  /** Article being edited; absent when creating one. */
  initial?: NewsArticle;
  today: string;
}

export function NewsEditor({ initial, today }: Props) {
  const router = useRouter();
  const editing = Boolean(initial);
  const [draft, setDraft] = useState<NewsDraft>(() => (initial ? draftFromArticle(initial) : newDraft(today)));
  const [slugTouched, setSlugTouched] = useState(editing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tried, setTried] = useState(false);

  const validation = useMemo(() => {
    try {
      return { article: parseNewsArticle(articleFromDraft(draft), "Article"), problem: "" };
    } catch (err) {
      return { article: null, problem: err instanceof Error ? err.message : "Article invalide." };
    }
  }, [draft]);

  const set = <K extends keyof NewsDraft>(key: K, value: NewsDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const setTitle = (title: string) =>
    setDraft((d) => ({ ...d, title, slug: slugTouched ? d.slug : slugifyNewsTitle(title) }));

  const setBlock = (i: number, patch: Partial<BlockDraft>) =>
    setDraft((d) => ({ ...d, blocks: d.blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)) }));
  const setSource = (i: number, patch: Partial<SourceDraft>) =>
    setDraft((d) => ({ ...d, sources: d.sources.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!validation.article) {
      setError(validation.problem);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await (editing ? saveNews(validation.article) : publishNews(validation.article));
      router.push(adminConfig.newsPath);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "L'enregistrement a échoué.");
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <Card title="En-tête" lead="Ce que Google et les réseaux affichent.">
        <Field label="Titre" htmlFor="news-title" hint={<Counter length={draft.title.trim().length} max={NEWS_TITLE_MAX} />}>
          <input id="news-title" value={draft.title} onChange={(e) => setTitle(e.target.value)} className={INPUT_CLASS} required />
        </Field>
        <Field
          label="Slug (adresse de l'article)"
          htmlFor="news-slug"
          hint={
            <span className="text-[12px] text-slate-500">
              {NEWS_PATH}/{draft.slug || "…"}
              {editing && " · ne peut plus changer une fois publié"}
            </span>
          }
        >
          <input
            id="news-slug"
            value={draft.slug}
            maxLength={NEWS_SLUG_MAX}
            disabled={editing}
            onChange={(e) => {
              setSlugTouched(true);
              set("slug", e.target.value.toLowerCase());
            }}
            className={INPUT_CLASS}
            required
          />
        </Field>
        <Field
          label="Description"
          htmlFor="news-description"
          hint={<Counter length={draft.description.trim().length} min={NEWS_DESCRIPTION_MIN} max={NEWS_DESCRIPTION_MAX} />}
        >
          <textarea id="news-description" value={draft.description} onChange={(e) => set("description", e.target.value)} className={TEXTAREA_CLASS} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Publié le" htmlFor="news-published" hint={<span className="text-[12px] text-slate-500">Une date future programme l&apos;article.</span>}>
            <input id="news-published" type="date" value={draft.publishedAt} onChange={(e) => set("publishedAt", e.target.value)} className={INPUT_CLASS} />
          </Field>
          <Field
            label="Mis à jour le (facultatif)"
            htmlFor="news-updated"
            hint={
              <span className="flex gap-3 text-[12px]">
                <button type="button" className="font-semibold text-ink underline hover:text-billet" onClick={() => set("updatedAt", today)}>
                  Aujourd&apos;hui
                </button>
                {draft.updatedAt && (
                  <button type="button" className="font-semibold text-slate-500 underline hover:text-billet" onClick={() => set("updatedAt", "")}>
                    Effacer
                  </button>
                )}
              </span>
            }
          >
            <input id="news-updated" type="date" value={draft.updatedAt} onChange={(e) => set("updatedAt", e.target.value)} className={INPUT_CLASS} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Auteur" htmlFor="news-author">
            <input id="news-author" value={draft.author} onChange={(e) => set("author", e.target.value)} className={INPUT_CLASS} />
          </Field>
          <Field label="Mots-clés (séparés par des virgules)" htmlFor="news-tags">
            <input id="news-tags" value={draft.tags} onChange={(e) => set("tags", e.target.value)} placeholder="SNCF, festivals 2027" className={INPUT_CLASS} />
          </Field>
        </div>
      </Card>

      <Card
        title="Image en avant"
        lead="Facultative, mais conseillée : elle s'affiche en haut de l'article, sur la carte de la liste, en image de partage et dans Google. Format paysage, 1200 px de large au moins."
      >
        <ImageField
          id="news-cover"
          value={draft.cover}
          onChange={(cover) => set("cover", cover)}
          hint="Format paysage, 1200 px de large au moins. JPEG, PNG ou WebP."
        />
      </Card>

      <Card title="Contenu" lead="Le chapeau s'affiche en gras sous le titre. Il faut au moins un intertitre.">
        <Field label="Chapeau" htmlFor="news-lead">
          <textarea id="news-lead" value={draft.lead} onChange={(e) => set("lead", e.target.value)} className={TEXTAREA_CLASS} />
        </Field>

        <ol className="grid gap-3">
          {draft.blocks.map((b, i) => (
            <li key={b.key} className="rounded-xl bg-page p-3 ring-1 ring-line">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor={`news-block-${i}-type`} className="sr-only">
                  Type du bloc {i + 1}
                </label>
                <select
                  id={`news-block-${i}-type`}
                  value={b.type}
                  onChange={(e) => setBlock(i, { type: e.target.value as BlockDraft["type"] })}
                  className="rounded-lg border border-line bg-white px-3 py-2 text-[14px] font-semibold text-ink"
                >
                  {(Object.keys(BLOCK_LABEL) as BlockDraft["type"][]).map((t) => (
                    <option key={t} value={t}>
                      {BLOCK_LABEL[t]}
                    </option>
                  ))}
                </select>
                <span className="flex-1" />
                <button type="button" aria-label={`Monter le bloc ${i + 1}`} disabled={i === 0} className={SMALL_BTN} onClick={() => set("blocks", move(draft.blocks, i, i - 1))}>
                  <IconChevron className="-rotate-90" />
                </button>
                <button
                  type="button"
                  aria-label={`Descendre le bloc ${i + 1}`}
                  disabled={i === draft.blocks.length - 1}
                  className={SMALL_BTN}
                  onClick={() => set("blocks", move(draft.blocks, i, i + 1))}
                >
                  <IconChevron className="rotate-90" />
                </button>
                <button
                  type="button"
                  aria-label={`Supprimer le bloc ${i + 1}`}
                  disabled={draft.blocks.length === 1}
                  className={SMALL_BTN}
                  onClick={() => set("blocks", draft.blocks.filter((_, j) => j !== i))}
                >
                  <IconClose />
                </button>
              </div>
              {b.type === "img" ? (
                <div className="mt-2">
                  <ImageField id={`news-block-${i}-image`} value={b.image} onChange={(image) => setBlock(i, { image })} />
                </div>
              ) : (
                <label htmlFor={`news-block-${i}-text`} className="sr-only">
                  Texte du bloc {i + 1}
                </label>
              )}
              {b.type === "img" ? null : b.type === "h2" ? (
                <input
                  id={`news-block-${i}-text`}
                  value={b.text}
                  onChange={(e) => setBlock(i, { text: e.target.value })}
                  placeholder="Intertitre"
                  className={`${INPUT_CLASS} mt-2 font-display font-extrabold`}
                />
              ) : (
                <textarea
                  id={`news-block-${i}-text`}
                  value={b.text}
                  onChange={(e) => setBlock(i, { text: e.target.value })}
                  placeholder={b.type === "ul" ? "Un élément par ligne" : "Paragraphe"}
                  className={`${TEXTAREA_CLASS} mt-2`}
                />
              )}
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(BLOCK_LABEL) as BlockDraft["type"][]).map((t) => (
            <Button key={t} kind="ghost" className="px-4 py-2.5 text-[14px]" onClick={() => set("blocks", [...draft.blocks, emptyBlock(t)])}>
              + {BLOCK_LABEL[t]}
            </Button>
          ))}
        </div>
      </Card>

      <Card title="Sources" lead="Au moins deux sources, en https. Elles sont affichées en bas de l'article.">
        <ol className="grid gap-3">
          {draft.sources.map((s, i) => (
            <li key={s.key} className="grid gap-2 rounded-xl bg-page p-3 ring-1 ring-line sm:grid-cols-[1fr_1fr_auto]">
              <label className="sr-only" htmlFor={`news-source-${i}-title`}>
                Titre de la source {i + 1}
              </label>
              <input id={`news-source-${i}-title`} value={s.title} onChange={(e) => setSource(i, { title: e.target.value })} placeholder="Titre" className={INPUT_CLASS} />
              <label className="sr-only" htmlFor={`news-source-${i}-publisher`}>
                Éditeur de la source {i + 1}
              </label>
              <input
                id={`news-source-${i}-publisher`}
                value={s.publisher}
                onChange={(e) => setSource(i, { publisher: e.target.value })}
                placeholder="Éditeur (ex. SNCF Voyageurs)"
                className={INPUT_CLASS}
              />
              <button
                type="button"
                aria-label={`Supprimer la source ${i + 1}`}
                className={`${SMALL_BTN} self-center justify-self-end sm:row-span-2`}
                onClick={() => set("sources", draft.sources.filter((_, j) => j !== i))}
              >
                <IconClose />
              </button>
              <label className="sr-only" htmlFor={`news-source-${i}-url`}>
                Adresse de la source {i + 1}
              </label>
              <input
                id={`news-source-${i}-url`}
                type="url"
                value={s.url}
                onChange={(e) => setSource(i, { url: e.target.value })}
                placeholder="https://…"
                className={`${INPUT_CLASS} sm:col-span-2`}
              />
            </li>
          ))}
        </ol>
        <Button kind="ghost" className="justify-self-start px-4 py-2.5 text-[14px]" onClick={() => set("sources", [...draft.sources, emptySource()])}>
          + Source
        </Button>
      </Card>

      <div className="sticky bottom-0 z-10 -mx-4 grid gap-3 border-t border-line bg-page/95 px-4 py-4 backdrop-blur md:mx-0 md:rounded-2xl md:border md:px-5">
        {(tried || error) && <FormError message={error || validation.problem} />}
        {!tried && !error && validation.problem && <p className="text-[13px] text-slate-500">À compléter : {validation.problem.replace(/^Article:?\s*/, "")}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" kind="primary" disabled={busy}>
            {busy ? "Enregistrement…" : editing ? "Enregistrer les modifications" : "Publier l'article"}
          </Button>
          <Link href={adminConfig.newsPath} className="text-[14px] font-semibold text-slate-500 underline hover:text-billet">
            Annuler
          </Link>
        </div>
      </div>
    </form>
  );
}
