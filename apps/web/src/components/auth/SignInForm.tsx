"use client";

import { LoginRequest } from "@meridian/core";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { Banner } from "@/components/meridian";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api/endpoints";
import { ApiRequestError } from "@/lib/api/client";
import { getMessages } from "@/messages";

const t = getMessages().signIn;
const noopSubscribe = () => () => {};

type FieldName = "email" | "password" | "totp";
type FieldErrors = Partial<Record<FieldName, string>>;

/** Turns a failed sign-in into copy we wrote; never echo server text. */
function failureMessage(err: unknown): string {
  if (err instanceof ApiRequestError) {
    if (err.isOffline) return t.offline;
    if (err.info.code === "unauthenticated" || err.info.code === "bad_request") return t.wrong;
    if (err.info.code === "rate_limited") return t.rateLimited;
  }
  return t.failed;
}

/**
 * Staff sign-in: email, password and the six-digit TOTP code, in one step
 * (the backend asks for all three together, so a wrong code doesn't reveal
 * whether the password was right). Submits by itself once the sixth digit
 * is typed.
 */
export function SignInForm({ showMockHint = false }: { showMockHint?: boolean }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const ids = { email: useId(), password: useId(), totp: useId(), hint: useId() };

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // False in the server HTML and until React hydrates. Until then the button
  // stays disabled, so the browser can never fall back to a native submit.
  const ready = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const parsed = LoginRequest.safeParse({ email, password, totp });
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as FieldName;
        next[field] ??= {
          email: t.emailInvalid,
          password: t.passwordInvalid,
          totp: t.codeInvalid,
        }[field];
      }
      setErrors(next);
      setFailure(null);
      return;
    }

    setErrors({});
    setFailure(null);
    setPending(true);
    try {
      await api.auth.login(parsed.data);
      setPassword("");
      router.replace("/dashboard");
      router.refresh();
    } catch (err) {
      setFailure(failureMessage(err));
      // A code is good for 30 seconds; make the next attempt start fresh.
      setTotp("");
      codeRef.current?.focus();
      setPending(false);
    }
  }

  return (
    // method="post": if a native submit ever happens, credentials go in a
    // body, never in the URL (history, logs, Referer).
    <form
      ref={formRef}
      method="post"
      onSubmit={onSubmit}
      noValidate
      aria-busy={pending}
      data-ready={ready || undefined}
    >
      <FieldGroup>
        {failure && <Banner tone="error">{failure}</Banner>}
        {showMockHint && <Banner tone="mock">{t.mockHint}</Banner>}

        <Field data-invalid={errors.email ? true : undefined}>
          <FieldLabel htmlFor={ids.email}>{t.email}</FieldLabel>
          <Input
            id={ids.email}
            name="email"
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={errors.email ? true : undefined}
          />
          {errors.email && <FieldError>{errors.email}</FieldError>}
        </Field>

        <Field data-invalid={errors.password ? true : undefined}>
          <FieldLabel htmlFor={ids.password}>{t.password}</FieldLabel>
          <Input
            id={ids.password}
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={errors.password ? true : undefined}
          />
          {errors.password && <FieldError>{errors.password}</FieldError>}
        </Field>

        <Field data-invalid={errors.totp ? true : undefined}>
          <FieldLabel htmlFor={ids.totp}>{t.code}</FieldLabel>
          <InputOTP
            ref={codeRef}
            id={ids.totp}
            name="totp"
            maxLength={6}
            inputMode="numeric"
            autoComplete="one-time-code"
            value={totp}
            onChange={setTotp}
            onComplete={() => formRef.current?.requestSubmit()}
            aria-describedby={ids.hint}
            aria-invalid={errors.totp ? true : undefined}
            containerClassName="gap-2"
          >
            <InputOTPGroup>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <InputOTPSlot key={i} index={i} className="size-11 text-lg" />
              ))}
            </InputOTPGroup>
          </InputOTP>
          <FieldDescription id={ids.hint}>{t.codeHint}</FieldDescription>
          {errors.totp && <FieldError>{errors.totp}</FieldError>}
        </Field>

        <Button type="submit" size="lg" disabled={pending || !ready} className="w-full">
          {pending && <Spinner />}
          {pending ? t.submitting : t.submit}
        </Button>
      </FieldGroup>
    </form>
  );
}
