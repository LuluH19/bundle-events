"use client";

import { useState } from "react";
import Link from "next/link";
import { captureEvent } from "@/src/lib/consent";
import { authConfig } from "@/src/config/auth";
import { Button } from "@/src/components/ui";
import { logIn, requestPasswordReset, requestSignupLink } from "@/src/services/account";
import { GoogleSignIn } from "@/src/components/auth/GoogleSignIn";
import { Field, FormError, INPUT_CLASS, PasswordField, RememberMe, SentNotice } from "@/src/components/auth/fields";

export type AuthMode = "login" | "signup" | "forgot";

export const AUTH_TITLES: Record<AuthMode, string> = {
  login: "Connexion",
  signup: "Créer un compte",
  forgot: "Mot de passe oublié",
};

type Status = "idle" | "busy" | "sent";

function useSubmit() {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const run = async (action: () => Promise<void>, done: Status = "idle") => {
    setStatus("busy");
    setError("");
    try {
      await action();
      setStatus(done);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
      setStatus("idle");
      return false;
    }
  };
  return { status, error, run };
}

function EmailField({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Adresse e-mail" htmlFor={id}>
      <input
        id={id}
        type="email"
        name="email"
        autoComplete="email"
        required
        maxLength={authConfig.maxEmailLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="toi@exemple.com"
        className={INPUT_CLASS}
      />
    </Field>
  );
}

function Switch({ children }: { children: React.ReactNode }) {
  return <p className="text-center text-[14px] text-slate-500">{children}</p>;
}

function SwitchButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="font-semibold text-ink underline hover:text-billet">
      {children}
    </button>
  );
}

export function LoginForm({ onSwitch, onSuccess }: { onSwitch: (m: AuthMode) => void; onSuccess: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const { status, error, run } = useSubmit();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => logIn({ email: email.trim().toLowerCase(), password, remember }));
    if (ok) {
      captureEvent("login_succeeded", { remember });
      onSuccess();
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <GoogleSignIn remember={remember} />
      <form onSubmit={submit} className="flex flex-col gap-4">
        <EmailField id="login-email" value={email} onChange={setEmail} />
        <PasswordField label="Mot de passe" value={password} onChange={setPassword} autoComplete="current-password" />
        <div className="-mt-2 text-right">
          <SwitchButton onClick={() => onSwitch("forgot")}>Mot de passe oublié ?</SwitchButton>
        </div>
        <RememberMe checked={remember} onChange={setRemember} label={`Rester connecté sur cet appareil pendant ${authConfig.rememberLabel}`} />
        <FormError message={error} />
        <Button type="submit" kind="primary" disabled={status === "busy"} className="w-full">
          {status === "busy" ? "Connexion…" : "Me connecter"}
        </Button>
        <Switch>
          Pas encore de compte ? <SwitchButton onClick={() => onSwitch("signup")}>Créer un compte</SwitchButton>
        </Switch>
      </form>
    </div>
  );
}

export function SignupRequestForm({ onSwitch }: { onSwitch: (m: AuthMode) => void }) {
  const [email, setEmail] = useState("");
  const { status, error, run } = useSubmit();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => requestSignupLink(email.trim().toLowerCase()), "sent");
    if (ok) captureEvent("signup_link_requested");
  };

  if (status === "sent") {
    return (
      <div className="flex flex-col gap-4">
        <SentNotice>
          C&apos;est envoyé à <strong className="ph-no-capture">{email}</strong>. Ouvre l&apos;e-mail de Bundle Events et clique sur le lien pour choisir ton pseudo et ton
          mot de passe. Pense à regarder tes spams.
        </SentNotice>
        <Switch>
          Déjà un compte ? <SwitchButton onClick={() => onSwitch("login")}>Me connecter</SwitchButton>
        </Switch>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <GoogleSignIn remember />
      <form onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-[15px] leading-relaxed text-slate-500">
          On t&apos;envoie un lien pour confirmer ton adresse. Tu choisiras ensuite ton pseudo et ton mot de passe.
        </p>
        <EmailField id="signup-email" value={email} onChange={setEmail} />
        <FormError message={error} />
        <Button type="submit" kind="primary" disabled={status === "busy"} className="w-full">
          {status === "busy" ? "Envoi…" : "Recevoir mon lien d'inscription"}
        </Button>
        <p className="text-[12px] leading-relaxed text-slate-500">
          On utilise ton e-mail uniquement pour ton compte et tes voyages.{" "}
          <Link href="/confidentialite" className="font-semibold text-ink underline hover:text-billet">
            Politique de confidentialité
          </Link>
        </p>
        <Switch>
          Déjà un compte ? <SwitchButton onClick={() => onSwitch("login")}>Me connecter</SwitchButton>
        </Switch>
      </form>
    </div>
  );
}

export function ForgotForm({ onSwitch }: { onSwitch: (m: AuthMode) => void }) {
  const [email, setEmail] = useState("");
  const { status, error, run } = useSubmit();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => requestPasswordReset(email.trim().toLowerCase()), "sent");
    if (ok) captureEvent("password_reset_requested");
  };

  if (status === "sent") {
    return (
      <div className="flex flex-col gap-4">
        <SentNotice>
          Si un compte existe pour <strong className="ph-no-capture">{email}</strong>, tu vas recevoir un lien pour choisir un nouveau mot de passe. Pense à regarder tes spams.
        </SentNotice>
        <Switch>
          <SwitchButton onClick={() => onSwitch("login")}>Retour à la connexion</SwitchButton>
        </Switch>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-[15px] leading-relaxed text-slate-500">Donne ton e-mail : on t&apos;envoie un lien pour choisir un nouveau mot de passe.</p>
      <EmailField id="forgot-email" value={email} onChange={setEmail} />
      <FormError message={error} />
      <Button type="submit" kind="dark" disabled={status === "busy"} className="w-full">
        {status === "busy" ? "Envoi…" : "Recevoir le lien"}
      </Button>
      <Switch>
        <SwitchButton onClick={() => onSwitch("login")}>Retour à la connexion</SwitchButton>
      </Switch>
    </form>
  );
}

export function AuthPanel({ mode, onMode, onSuccess }: { mode: AuthMode; onMode: (m: AuthMode) => void; onSuccess: () => void }) {
  if (mode === "signup") return <SignupRequestForm onSwitch={onMode} />;
  if (mode === "forgot") return <ForgotForm onSwitch={onMode} />;
  return <LoginForm onSwitch={onMode} onSuccess={onSuccess} />;
}
