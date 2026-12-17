"use client";

import { useId, useState, type ReactNode } from "react";
import { IconCheck, IconEye, IconEyeOff } from "@/src/components/ui";
import { checkPassword, PASSWORD_RULES, PASSWORD_SCORE_LABEL, passwordScore } from "@/src/utils/password";

export const INPUT_CLASS =
  "field-input w-full rounded-xl border border-line bg-white px-4 py-3.5 text-[16px] text-ink md:text-[15px] transition-colors placeholder:text-slate-400 focus:border-ink disabled:bg-page disabled:text-slate-500";

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor: string }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={htmlFor} className="eyebrow text-slate-500">
        {label}
      </label>
      {children}
      {hint}
    </div>
  );
}

interface PasswordFieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: "current-password" | "new-password";
  withRules?: boolean;
  context?: { email?: string | null; pseudo?: string | null };
  name?: string;
}

const STRENGTH_COLOR = ["bg-line", "bg-billet", "bg-car", "bg-ok", "bg-ok"];

export function PasswordField({ label, value, onChange, autoComplete, withRules = false, context, name = "password" }: PasswordFieldProps) {
  const id = useId();
  const rulesId = `${id}-rules`;
  const [visible, setVisible] = useState(false);
  const checks = checkPassword(value, context);
  const score = passwordScore(value, context);

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="eyebrow text-slate-500">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={withRules ? rulesId : undefined}
          className={`${INPUT_CLASS} pr-12`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
          aria-pressed={visible}
          className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-page hover:text-ink"
        >
          {visible ? <IconEyeOff size={18} /> : <IconEye size={18} />}
        </button>
      </div>
      {withRules && (
        <div id={rulesId} className="grid gap-2">
          <div className="flex items-center gap-2" aria-hidden>
            <div className="grid flex-1 grid-cols-4 gap-1">
              {[1, 2, 3, 4].map((i) => (
                <span key={i} className={`h-1.5 rounded-full transition-colors ${i <= score ? STRENGTH_COLOR[score] : "bg-line"}`} />
              ))}
            </div>
            <span className="w-20 text-right text-[12px] font-semibold text-slate-500">{PASSWORD_SCORE_LABEL[score]}</span>
          </div>
          <ul className="grid gap-1 sm:grid-cols-2" aria-label="Critères du mot de passe">
            {PASSWORD_RULES.map((r) => {
              const ok = !!value && checks[r.id];
              return (
                <li key={r.id} className={`flex items-center gap-1.5 text-[12px] ${ok ? "text-ok" : "text-slate-500"}`}>
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${ok ? "bg-ok-soft" : "bg-page ring-1 ring-line"}`}>
                    {ok && <IconCheck size={11} />}
                  </span>
                  {r.label}
                  <span className="sr-only">{ok ? " : respecté" : " : pas encore"}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

export function RememberMe({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-white px-3 py-2.5 ring-1 ring-line">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-ink" />
      <span className="text-[13px] leading-relaxed text-ink">{label}</span>
    </label>
  );
}

export function FormError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl bg-billet-soft px-3 py-2.5 text-[13px] font-medium text-ember-ink">
      {message}
    </p>
  );
}

export function SentNotice({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-xl bg-ok-soft p-4" role="status">
      <IconCheck size={18} className="mt-0.5 shrink-0 text-ok" />
      <p className="text-[14px] leading-relaxed text-ink">{children}</p>
    </div>
  );
}
