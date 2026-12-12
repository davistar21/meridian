"use client";

import { CameraIcon, LockIcon, UserRoundXIcon } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { Banner } from "@/components/meridian";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { createVault, isValidPin, type Unlocked } from "@/lib/observer/vault";
import { getMessages } from "@/messages";
import { LanguagePicker } from "./LanguagePicker";

const t = getMessages().capture;

export function Welcome({ onNext }: { onNext: () => void }) {
  return (
    <section className="flex flex-1 flex-col gap-5">
      <LanguagePicker />
      <h1 className="mt-2 text-3xl font-bold tracking-tight">{t.welcome.title}</h1>
      <ul className="flex flex-col gap-3 text-[15px] leading-relaxed">
        {t.welcome.points.map((p, i) => {
          // One icon per point, in the order the copy gives them: sealed, anonymous, locked.
          const Icon = [CameraIcon, UserRoundXIcon, LockIcon][i] ?? LockIcon;
          return (
            <li key={p} className="flex gap-3 rounded-xl border border-line bg-surface p-4">
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-700"
              >
                <Icon className="size-5" />
              </span>
              <span>{p}</span>
            </li>
          );
        })}
      </ul>
      <Button size="lg" className="mt-auto w-full" onClick={onNext}>
        {t.welcome.next}
      </Button>
    </section>
  );
}

type Errors = Partial<Record<"pin" | "confirm" | "duress", string>>;

/** Both PINs are chosen once; the data key is wrapped by each. */
export function PinSetup({ onDone }: { onDone: (u: Unlocked) => void }) {
  const id = useId();
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [duress, setDuress] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: Errors = {};
    if (!isValidPin(pin)) next.pin = t.pins.invalid;
    else if (confirm !== pin) next.confirm = t.pins.mismatch;
    if (!isValidPin(duress)) next.duress = t.pins.invalid;
    else if (duress === pin) next.duress = t.pins.same;
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setPending(true);
    setFailed(false);
    try {
      onDone(await createVault(pin, duress));
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  const pinInput = (
    key: keyof Errors,
    value: string,
    set: (v: string) => void,
    label: string,
    hint?: string,
  ) => (
    <Field data-invalid={errors[key] ? true : undefined}>
      <FieldLabel htmlFor={`${id}-${key}`}>{label}</FieldLabel>
      <Input
        id={`${id}-${key}`}
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={8}
        value={value}
        onChange={(e) => set(e.target.value.replace(/\D/g, ""))}
        aria-invalid={errors[key] ? true : undefined}
        aria-describedby={hint ? `${id}-${key}-hint` : undefined}
      />
      {hint && <FieldDescription id={`${id}-${key}-hint`}>{hint}</FieldDescription>}
      {errors[key] && <FieldError>{errors[key]}</FieldError>}
    </Field>
  );

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-1 flex-col gap-5">
      <h1 className="text-2xl font-bold tracking-tight">{t.pins.title}</h1>
      {failed && <Banner tone="error">{t.unsupported}</Banner>}
      <FieldGroup>
        {pinInput("pin", pin, setPin, t.pins.pin, t.pins.pinHint)}
        {pinInput("confirm", confirm, setConfirm, t.pins.confirm)}
        {pinInput("duress", duress, setDuress, t.pins.duress, t.pins.duressHint)}
      </FieldGroup>
      <Button type="submit" size="lg" className="mt-auto w-full" disabled={pending}>
        {pending && <Spinner />}
        {pending ? t.pins.saving : t.pins.save}
      </Button>
    </form>
  );
}
