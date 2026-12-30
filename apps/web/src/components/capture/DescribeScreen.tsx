"use client";

import { IncidentType, type Place, type PseudonymCredential } from "@meridian/core";
import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { Banner, ConfirmDialog } from "@/components/meridian";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { signCapture, type LocationFix } from "@/lib/observer/evidence";
import { enqueue } from "@/lib/observer/outbox";
import { deviceKey } from "@/lib/observer/vault";
import { loadPlaces } from "@/lib/observer/places";
import { getMessages } from "@/messages";
import type { Capture } from "./Recorder";

const m = getMessages();
const t = m.capture.describe;

/** Metres between two points (haversine). Only used to suggest the nearest place. */
function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

function nearest(places: Place[], at: LocationFix | null) {
  if (!at || places.length === 0) return null;
  return places.reduce((best, p) =>
    distanceM(at, p.location) < distanceM(at, best.location) ? p : best,
  );
}

type Errors = Partial<Record<"place" | "type" | "note", string>>;

export function DescribeScreen({
  capture,
  credentials,
  vaultKey,
  duress,
  onSaved,
  onDiscard,
}: {
  capture: Capture;
  /** One per ward this observer covers. */
  credentials: readonly PseudonymCredential[];
  vaultKey: CryptoKey;
  duress: boolean;
  onSaved: () => void;
  onDiscard: () => void;
}) {
  const id = useId();
  const wardKey = credentials.map((c) => c.wardId).join(",");
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [placesFailed, setPlacesFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  // The nearest place is chosen for the observer; the full list opens only on "Change".
  const [browsing, setBrowsing] = useState(false);
  const [placeId, setPlaceId] = useState("");
  const [type, setType] = useState<IncidentType | "">("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let current = true;
    loadPlaces(vaultKey, wardKey.split(",")).then(
      (items) => {
        if (!current) return;
        setPlaces(items);
        setPlacesFailed(false);
        const near = nearest(items, capture.location);
        setPlaceId((chosen) => chosen || near?.id || "");
      },
      () => current && setPlacesFailed(true),
    );
    return () => {
      current = false;
    };
  }, [vaultKey, wardKey, capture.location, attempt]);

  const near = useMemo(() => nearest(places ?? [], capture.location), [places, capture.location]);
  const chosen = places?.find((p) => p.id === placeId) ?? null;
  const collapsed = !browsing && chosen !== null;
  const shown = useMemo(() => {
    if (collapsed && chosen) return [chosen];
    const q = query.trim().toLowerCase();
    return (places ?? []).filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q),
    );
  }, [places, query, collapsed, chosen]);
  const firstError = errors.place ?? errors.type ?? errors.note;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    const next: Errors = {};
    if (!placeId) next.place = t.placeRequired;
    if (!type) next.type = t.typeRequired;
    if (type === "other" && !note.trim()) next.note = t.noteMissing;
    setErrors(next);
    if (Object.keys(next).length > 0 || !type) return;

    // The credential the outbox will send with: the one for this place's ward.
    const issuerKeyId = (credentials.find((c) => c.wardId === chosen?.wardId) ?? credentials[0])
      ?.issuerKeyId;
    if (!issuerKeyId) return setFailed(true);

    setPending(true);
    setFailed(false);
    try {
      const signedManifest = await signCapture({
        ...capture,
        placeId,
        observerType: type,
        keyPair: await deviceKey(vaultKey, issuerKeyId),
      });
      await enqueue(
        vaultKey,
        {
          signedManifest,
          note: note.trim() || null,
          duress,
          ...(chosen ? { wardId: chosen.wardId } : {}),
        },
        capture.evidence.media,
        capture.evidence.sensorLog,
      );
      onSaved();
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-1 flex-col gap-7">
      <h1 className="text-2xl font-bold tracking-tight">{t.title}</h1>
      {failed && <Banner tone="error">{t.failed}</Banner>}

      <FieldSet data-invalid={errors.place ? true : undefined}>
        <FieldLegend variant="label">{t.place}</FieldLegend>
        <FieldDescription>{t.placeHint}</FieldDescription>
        {placesFailed ? (
          <Banner tone="error">
            {t.placesFailed}{" "}
            <button
              type="button"
              className="font-semibold underline"
              onClick={() => setAttempt((n) => n + 1)}
            >
              {m.common.retry}
            </button>
          </Banner>
        ) : places === null ? (
          <Spinner />
        ) : (
          <>
            {!collapsed && (
              <Input
                type="search"
                aria-label={t.search}
                placeholder={t.search}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            )}
            <RadioGroup
              value={placeId}
              onValueChange={(v) => {
                setPlaceId(v);
                setBrowsing(false);
                setQuery("");
              }}
              className="gap-2"
            >
              {shown.length === 0 && <p className="text-sm text-ink-2">{t.noPlaces}</p>}
              {shown.map((p) => (
                <label
                  key={p.id}
                  htmlFor={`${id}-p-${p.id}`}
                  className="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface p-3 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary-50"
                >
                  <RadioGroupItem id={`${id}-p-${p.id}`} value={p.id} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-semibold">{p.name}</span>
                    <span className="block text-[13px] text-ink-2">
                      {m.placeKinds[p.kind]} · {p.code}
                      {near?.id === p.id && ` · ${t.nearest}`}
                    </span>
                  </span>
                  {collapsed && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.preventDefault();
                        setBrowsing(true);
                      }}
                    >
                      {t.change}
                    </Button>
                  )}
                </label>
              ))}
            </RadioGroup>
          </>
        )}
        {errors.place && <FieldError>{errors.place}</FieldError>}
      </FieldSet>

      <FieldSet data-invalid={errors.type ? true : undefined}>
        <FieldLegend variant="label">{t.type}</FieldLegend>
        <RadioGroup
          value={type}
          onValueChange={(v) => setType(v as IncidentType)}
          className="grid grid-cols-2 gap-2"
        >
          {IncidentType.options.map((o) => (
            <label
              key={o}
              htmlFor={`${id}-t-${o}`}
              className="flex min-h-14 cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-2 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary-50 has-[[data-state=checked]]:font-semibold"
            >
              <RadioGroupItem id={`${id}-t-${o}`} value={o} />
              <span className="text-[15px] leading-tight">{m.incidentTypes[o]}</span>
            </label>
          ))}
        </RadioGroup>
        {errors.type && <FieldError>{errors.type}</FieldError>}
      </FieldSet>

      <Field data-invalid={errors.note ? true : undefined}>
        <FieldLabel htmlFor={`${id}-note`}>{t.note}</FieldLabel>
        <Textarea
          id={`${id}-note`}
          rows={3}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          aria-invalid={errors.note ? true : undefined}
          aria-describedby={`${id}-note-hint`}
        />
        <FieldDescription id={`${id}-note-hint`}>
          {type === "other" ? t.noteRequired : t.noteOptional}
        </FieldDescription>
        {errors.note && <FieldError>{errors.note}</FieldError>}
      </Field>

      {/* Pinned to the bottom so sending never needs a scroll, with the first problem right above it. */}
      <div className="sticky bottom-0 -mx-5 mt-auto flex flex-col gap-2 border-t border-line bg-ground/95 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        {/* A visual repeat of the field's own error, which screen readers already hear. */}
        {firstError && (
          <p aria-hidden="true" className="text-sm font-semibold text-flag">
            {firstError}
          </p>
        )}
        <div className="flex gap-3">
          <ConfirmDialog
            title={t.discardTitle}
            body={t.discardBody}
            confirm={t.discard}
            cancel={t.keep}
            onConfirm={onDiscard}
          >
            <Button type="button" variant="outline" size="lg" className="flex-1">
              {t.discard}
            </Button>
          </ConfirmDialog>
          <Button type="submit" size="lg" className="flex-1" disabled={pending}>
            {pending && <Spinner />}
            {pending ? t.saving : t.save}
          </Button>
        </div>
      </div>
    </form>
  );
}
