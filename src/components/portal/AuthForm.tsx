"use client";

import { useActionState, useState } from "react";
import { Check, Eye, EyeOff, LoaderCircle } from "lucide-react";

import { authenticate, type AuthFormState } from "@/app/portal/sign-in/actions";
import { checkPasswordStrength } from "@/lib/password-strength";

const initialState: AuthFormState = { error: null };

const METER_COLORS = ["bg-neutral-200", "bg-red-500", "bg-amber-500", "bg-emerald-500", "bg-emerald-700"];
const LABEL_COLORS = ["text-neutral-500", "text-red-700", "text-amber-700", "text-emerald-700", "text-emerald-800"];

export function AuthForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(authenticate, initialState);
  const [intent, setIntent] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [mode, setMode] = useState<"signin" | "signup">("signin");

  const strength = checkPasswordStrength(password);
  const showMeter = mode === "signup" && password.length > 0;
  const signupBlocked = mode === "signup" && !strength.acceptable;

  const fieldClass = (field: "email" | "password") =>
    `mt-2 w-full rounded-xl border px-4 py-3 outline-none transition-colors focus:border-emerald-700 ${
      state.error && state.field === field && !pending ? "border-red-400 bg-red-50/40" : "border-neutral-300"
    }`;

  return (
    <form action={formAction} className="mt-8 space-y-4 rounded-2xl border border-neutral-200 p-6" aria-busy={pending}>
      <div role="tablist" aria-label="Sign in or create account" className="grid grid-cols-2 rounded-full bg-neutral-100 p-1 text-sm font-semibold">
        {(["signin", "signup"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={mode === tab}
            onClick={() => setMode(tab)}
            disabled={pending}
            className={`rounded-full px-4 py-2 transition-colors ${mode === tab ? "bg-white text-black shadow-sm" : "text-neutral-500 hover:text-black"}`}
          >
            {tab === "signin" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>

      {state.error && !pending && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
          {state.error}
          {state.error.includes("already exists") && mode === "signup" && (
            <>
              {" "}
              <button type="button" onClick={() => setMode("signin")} className="font-semibold underline underline-offset-2">
                Switch to sign in
              </button>
            </>
          )}
        </p>
      )}

      <input type="hidden" name="next" value={next} />

      <label className="block text-sm font-medium text-neutral-800">
        Email
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={state.field === "email" || undefined}
          className={fieldClass("email")}
        />
      </label>

      <label className="block text-sm font-medium text-neutral-800">
        Password
        <span className="relative mt-2 block">
          <input
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            required
            minLength={8}
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={state.field === "password" || undefined}
            aria-describedby={showMeter ? "password-strength" : undefined}
            className={`${fieldClass("password")} mt-0 pr-12`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((shown) => !shown)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-neutral-500 hover:text-black"
          >
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </span>
      </label>

      {showMeter && (
        <div id="password-strength" aria-live="polite" className="space-y-2">
          <div className="flex items-center gap-3">
            <div className="grid flex-1 grid-cols-4 gap-1.5">
              {[1, 2, 3, 4].map((bar) => (
                <span key={bar} className={`h-1.5 rounded-full transition-colors ${bar <= strength.score ? METER_COLORS[strength.score] : "bg-neutral-200"}`} />
              ))}
            </div>
            <span className={`w-16 text-right text-xs font-semibold ${LABEL_COLORS[strength.score]}`}>{strength.label}</span>
          </div>
          <ul className="grid grid-cols-1 gap-1 text-xs sm:grid-cols-2">
            {strength.checks.map((check) => (
              <li key={check.id} className={`flex items-center gap-1.5 ${check.met ? "text-emerald-700" : "text-neutral-500"}`}>
                <Check size={14} className={check.met ? "opacity-100" : "opacity-30"} aria-hidden />
                <span>{check.label}</span>
                <span className="sr-only">{check.met ? "(done)" : "(missing)"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <button
        type="submit"
        name="intent"
        value={mode}
        onClick={() => setIntent(mode)}
        disabled={pending || signupBlocked}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-black px-5 py-3 font-semibold text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-400"
      >
        {pending && <LoaderCircle size={18} className="animate-spin" aria-hidden />}
        {pending
          ? intent === "signup" ? "Creating account…" : "Signing in…"
          : mode === "signup" ? "Create account" : "Sign in"}
      </button>
    </form>
  );
}
