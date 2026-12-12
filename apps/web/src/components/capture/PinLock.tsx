"use client";

import { NotebookPenIcon } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { unlockVault, type Unlocked } from "@/lib/observer/vault";
import { getMessages } from "@/messages";

const t = getMessages().capture.lock;

/** Looks like any notes app's lock. Either PIN works; the app decides what to show. */
export function PinLock({ onUnlock }: { onUnlock: (u: Unlocked) => void }) {
  const id = useId();
  const [pin, setPin] = useState("");
  const [wrong, setWrong] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    const unlocked = await unlockVault(pin);
    if (unlocked) {
      onUnlock(unlocked);
      return;
    }
    setWrong(true);
    setPin("");
    setPending(false);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-1 flex-col justify-center gap-5">
      {/* Plain on purpose: this screen is the disguise, so no Meridian branding. */}
      <div className="flex flex-col items-center gap-3">
        <span
          aria-hidden="true"
          className="flex size-14 items-center justify-center rounded-2xl bg-surface shadow-sm ring-1 ring-line"
        >
          <NotebookPenIcon className="size-7 text-ink-2" />
        </span>
        <h1 className="text-center text-2xl font-bold tracking-tight">{t.title}</h1>
      </div>
      <Field data-invalid={wrong ? true : undefined}>
        <FieldLabel htmlFor={`${id}-pin`} className="justify-center">
          {t.prompt}
        </FieldLabel>
        <Input
          id={`${id}-pin`}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={8}
          className="h-12 text-center text-2xl tracking-[0.5em]"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          aria-invalid={wrong ? true : undefined}
        />
        {wrong && <FieldError className="text-center">{t.wrong}</FieldError>}
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={pending || pin.length < 4}>
        {pending && <Spinner />}
        {pending ? t.unlocking : t.unlock}
      </Button>
    </form>
  );
}
