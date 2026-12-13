"use client";

import { SignCertificateRequest, type EvidencePack as EvidencePackSchema } from "@meridian/core";
import type { z } from "zod";
import { DownloadIcon } from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";
import { Banner, HashText, StatusBadge } from "@/components/meridian";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { ApiRequestError } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { fill, formatDateTime } from "@/lib/incidents/format";
import { getMessages } from "@/messages";

type EvidencePack = z.infer<typeof EvidencePackSchema>;

const t = getMessages().evidence;
const POLL_MS = 2_000;

/**
 * There is no "list packs for an incident" endpoint yet, so the last pack id
 * is kept in memory for this tab: it survives moving between pages, not a
 * reload. Replace with the list endpoint when the backend has one.
 */
const lastPack = new Map<string, string>();

type State =
  | { kind: "none" }
  | { kind: "starting" }
  | { kind: "pack"; pack: EvidencePack; mocked: boolean }
  | { kind: "error"; message: string };

function errorMessage(err: unknown, fallback: string) {
  if (err instanceof ApiRequestError && err.info.code === "forbidden") return t.forbidden;
  return fallback;
}

/**
 * Legal builds an evidence pack for one incident, downloads it, and signs the
 * draft certificate (PRD demo step 6). The pack is built by a server job, so
 * this polls until it is ready.
 */
export function EvidencePanel({ incidentId }: { incidentId: string }) {
  const [packId, setPackId] = useState<string | null>(null);
  const [state, setState] = useState<State>({ kind: "none" });
  const [tick, setTick] = useState(0);

  // Pick up a pack started earlier in this tab.
  useEffect(() => {
    const timer = setTimeout(() => setPackId(lastPack.get(incidentId) ?? null));
    return () => clearTimeout(timer);
  }, [incidentId]);

  useEffect(() => {
    if (!packId) return;
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    async function load(id: string) {
      try {
        const res = await api.evidence.get(id);
        if (!current) return;
        failures = 0;
        setState({ kind: "pack", pack: res.data, mocked: res.mocked });
        if (res.data.status === "building") timer = setTimeout(() => void load(id), POLL_MS);
      } catch (err) {
        if (!current) return;
        // A pack from another deployment or a wiped database: start again.
        if (err instanceof ApiRequestError && err.info.status === 404) {
          lastPack.delete(incidentId);
          setState({ kind: "none" });
          return;
        }
        // A slow or dropped check isn't a failed pack: try a few more times first.
        if (++failures < 3) {
          timer = setTimeout(() => void load(id), POLL_MS);
          return;
        }
        setState({ kind: "error", message: errorMessage(err, t.loadFailed) });
      }
    }
    void load(packId);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [packId, incidentId, tick]);

  async function build() {
    setState({ kind: "starting" });
    try {
      const res = await api.evidence.create(incidentId);
      lastPack.set(incidentId, res.data.packId);
      setPackId(res.data.packId);
      setTick((n) => n + 1);
    } catch (err) {
      setState({ kind: "error", message: errorMessage(err, t.failed) });
    }
  }

  return (
    <section
      aria-labelledby="evidence-title"
      className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4"
      data-testid="evidence-panel"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="evidence-title" className="font-serif text-xl font-semibold">
          {t.title}
        </h2>
        {state.kind === "pack" && state.mocked && <StatusBadge kind="mock" />}
      </div>

      {state.kind === "error" && <Banner tone="error">{state.message}</Banner>}
      {state.kind === "error" && packId && (
        <Button variant="outline" className="w-full" onClick={() => setTick((n) => n + 1)}>
          {t.checkAgain}
        </Button>
      )}

      {(state.kind === "none" || state.kind === "starting" || state.kind === "error") && (
        <>
          <p className="text-sm text-ink-2">{t.intro}</p>
          <Button onClick={build} disabled={state.kind === "starting"} className="w-full">
            {state.kind === "starting" && <Spinner />}
            {t.build}
          </Button>
        </>
      )}

      {state.kind === "pack" && state.pack.status === "building" && (
        <p className="flex items-center gap-2 text-sm" role="status">
          <Spinner />
          {t.building}
        </p>
      )}

      {state.kind === "pack" && state.pack.status === "failed" && (
        <>
          <Banner tone="error">{t.failed}</Banner>
          <Button variant="outline" onClick={build}>
            {t.rebuild}
          </Button>
        </>
      )}

      {state.kind === "pack" && state.pack.status === "ready" && (
        <ReadyPack pack={state.pack} onSigned={() => setTick((n) => n + 1)} onRebuild={build} />
      )}
    </section>
  );
}

function ReadyPack({
  pack,
  onSigned,
  onRebuild,
}: {
  pack: EvidencePack;
  onSigned: () => void;
  onRebuild: () => void;
}) {
  const signed = pack.certificate.status === "signed";
  return (
    <div className="flex flex-col gap-4">
      {pack.sha256 && (
        <div className="flex flex-col gap-1">
          <HashText label={t.hash} value={pack.sha256} keep={8} />
          <p className="text-xs text-ink-2">{t.hashNote}</p>
        </div>
      )}

      {pack.downloadUrl ? (
        <div className="flex flex-col gap-1">
          <Button asChild variant="outline">
            <a href={pack.downloadUrl} download>
              <DownloadIcon aria-hidden="true" />
              {t.download}
            </a>
          </Button>
          <p className="text-xs text-ink-2">{t.downloadNote}</p>
        </div>
      ) : (
        <p className="text-sm text-ink-2">{t.noDownload}</p>
      )}

      <div className="flex flex-col gap-2 border-t border-line-soft pt-3">
        <h3 className="font-semibold">{t.certificate}</h3>
        {signed ? (
          <p className="text-sm" data-testid="certificate-signed">
            <StatusBadge kind="pass">
              {fill(t.signed, {
                name: pack.certificate.signedByName ?? "",
                time: pack.certificate.signedAt ? formatDateTime(pack.certificate.signedAt) : "",
              })}
            </StatusBadge>
          </p>
        ) : (
          <SignForm packId={pack.id} onSigned={onSigned} />
        )}
      </div>

      <Button variant="ghost" size="sm" className="self-start" onClick={onRebuild}>
        {t.newPack}
      </Button>
    </div>
  );
}

type Errors = Partial<Record<"name" | "position" | "attest", string>>;

function SignForm({ packId, onSigned }: { packId: string; onSigned: () => void }) {
  const id = useId();
  const [name, setName] = useState("");
  const [position, setPosition] = useState("");
  const [attest, setAttest] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setFailure(null);
    const next: Errors = {};
    if (name.trim().length < 2) next.name = t.missing.name;
    if (position.trim().length < 2) next.position = t.missing.position;
    if (!attest) next.attest = t.missing.attest;
    setErrors(next);
    const body = SignCertificateRequest.safeParse({
      officerName: name.trim(),
      officerPosition: position.trim(),
      attestation: attest,
    });
    if (Object.keys(next).length > 0 || !body.success) return;

    setPending(true);
    try {
      await api.evidence.sign(packId, body.data);
      onSigned();
    } catch (err) {
      setFailure(errorMessage(err, t.signFailed));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-busy={pending}>
      <FieldGroup className="gap-4">
        <p className="text-xs text-ink-2">{t.draftNote}</p>
        {failure && <Banner tone="error">{failure}</Banner>}
        <Field data-invalid={errors.name ? true : undefined}>
          <FieldLabel htmlFor={`${id}-name`}>{t.officerName}</FieldLabel>
          <Input
            id={`${id}-name`}
            value={name}
            maxLength={200}
            autoComplete="name"
            onChange={(e) => setName(e.target.value)}
            aria-invalid={errors.name ? true : undefined}
          />
          {errors.name && <FieldError>{errors.name}</FieldError>}
        </Field>
        <Field data-invalid={errors.position ? true : undefined}>
          <FieldLabel htmlFor={`${id}-pos`}>{t.officerPosition}</FieldLabel>
          <Input
            id={`${id}-pos`}
            value={position}
            maxLength={200}
            autoComplete="organization-title"
            onChange={(e) => setPosition(e.target.value)}
            aria-invalid={errors.position ? true : undefined}
          />
          {errors.position && <FieldError>{errors.position}</FieldError>}
        </Field>
        <Field orientation="horizontal" data-invalid={errors.attest ? true : undefined}>
          <Checkbox
            id={`${id}-attest`}
            checked={attest}
            onCheckedChange={(v) => setAttest(v === true)}
            aria-invalid={errors.attest ? true : undefined}
          />
          <FieldLabel htmlFor={`${id}-attest`} className="font-normal">
            {t.attest}
          </FieldLabel>
        </Field>
        {errors.attest && <FieldError>{errors.attest}</FieldError>}
        <Button type="submit" disabled={pending}>
          {pending && <Spinner />}
          {pending ? t.signing : t.sign}
        </Button>
      </FieldGroup>
    </form>
  );
}
