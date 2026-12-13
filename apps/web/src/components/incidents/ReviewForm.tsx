"use client";

import {
  IncidentType,
  ReviewOutcome,
  SubmitReviewRequest,
  type IncidentDetail,
} from "@meridian/core";
import { useId, useState, type FormEvent } from "react";
import { Banner } from "@/components/meridian";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ApiRequestError } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { fill } from "@/lib/incidents/format";
import { getMessages } from "@/messages";

const m = getMessages();
const t = m.review;

type Errors = Partial<Record<"credible" | "type" | "outcome" | "escalatedTo" | "comment", string>>;

function failureMessage(err: unknown) {
  if (err instanceof ApiRequestError) {
    if (err.isOffline) return t.offline;
    if (err.info.code === "forbidden") return t.forbidden;
  }
  return t.failed;
}

/**
 * The three questions of a review (PRD v0.4 F3.5): is it credible, is the
 * type right, and what happens now. Exactly one outcome per review.
 */
export function ReviewForm({
  incident,
  onSaved,
}: {
  incident: IncidentDetail;
  onSaved: (next: IncidentDetail) => void;
}) {
  const id = useId();
  const [credible, setCredible] = useState<"yes" | "no" | "">("");
  const [typeChoice, setTypeChoice] = useState<"keep" | "correct" | "">("");
  const [correctedType, setCorrectedType] = useState<IncidentType | "">("");
  const [outcome, setOutcome] = useState<ReviewOutcome | "">("");
  const [escalatedTo, setEscalatedTo] = useState("");
  const [comment, setComment] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);

  const notCredible = credible === "no";
  const effectiveOutcome = notCredible ? "dismiss" : outcome;

  function validate(): SubmitReviewRequest | null {
    const next: Errors = {};
    if (!credible) next.credible = t.missing.credible;
    // A dismissal doesn't need the type settled.
    if (!typeChoice && !notCredible) next.type = t.missing.typeChoice;
    if (typeChoice === "correct" && !correctedType) next.type = t.missing.type;
    if (typeChoice === "correct" && correctedType === incident.type) next.type = t.missing.sameType;
    if (!effectiveOutcome) next.outcome = t.missing.outcome;

    const parsed = SubmitReviewRequest.safeParse({
      credible: credible === "yes",
      correctedType: typeChoice === "correct" && correctedType ? correctedType : undefined,
      outcome: effectiveOutcome || undefined,
      escalatedTo: effectiveOutcome === "escalate" && escalatedTo.trim() ? escalatedTo : undefined,
      comment: comment.trim() ? comment : undefined,
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "escalatedTo") next.escalatedTo ??= t.missing.escalatedTo;
        if (field === "comment" && effectiveOutcome === "dismiss") {
          next.comment ??= t.missing.reason;
        }
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0 && parsed.success ? parsed.data : null;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setSaved(false);
    setFailure(null);
    const body = validate();
    if (!body) return;

    setPending(true);
    try {
      const res = await api.incidents.submitReview(incident.id, body);
      onSaved(res.data.incident);
      setCredible("");
      setTypeChoice("");
      setCorrectedType("");
      setOutcome("");
      setEscalatedTo("");
      setComment("");
      setSaved(true);
    } catch (err) {
      setFailure(failureMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-busy={pending} aria-labelledby={`${id}-title`}>
      <FieldGroup>
        <h2 id={`${id}-title`} className="font-serif text-xl font-semibold">
          {t.title}
        </h2>
        {failure && <Banner tone="error">{failure}</Banner>}
        {saved && <Banner tone="info">{t.saved}</Banner>}

        <FieldSet data-invalid={errors.credible ? true : undefined}>
          <FieldLegend variant="label">{t.credible}</FieldLegend>
          <RadioGroup
            value={credible}
            onValueChange={(v) => setCredible(v as "yes" | "no")}
            className="grid grid-cols-2 gap-2"
            aria-invalid={errors.credible ? true : undefined}
          >
            <Choice id={`${id}-cy`} value="yes" label={t.credibleYes} />
            <Choice id={`${id}-cn`} value="no" label={t.credibleNo} />
          </RadioGroup>
          {errors.credible && <FieldError>{errors.credible}</FieldError>}
        </FieldSet>

        <FieldSet data-invalid={errors.type ? true : undefined}>
          <FieldLegend variant="label">{t.type}</FieldLegend>
          <RadioGroup
            value={typeChoice}
            onValueChange={(v) => setTypeChoice(v as "keep" | "correct")}
            className="gap-2"
            aria-invalid={errors.type ? true : undefined}
          >
            <Choice
              id={`${id}-tk`}
              value="keep"
              label={fill(t.keepType, { type: m.incidentTypes[incident.type] })}
            />
            <Choice id={`${id}-tc`} value="correct" label={t.correctType} />
          </RadioGroup>
          {typeChoice === "correct" && (
            <Field data-invalid={errors.type ? true : undefined}>
              <FieldLabel htmlFor={`${id}-type`}>{t.newType}</FieldLabel>
              <Select
                value={correctedType}
                onValueChange={(v) => setCorrectedType(v as IncidentType)}
              >
                <SelectTrigger
                  id={`${id}-type`}
                  className="w-full"
                  aria-invalid={errors.type ? true : undefined}
                >
                  <SelectValue placeholder={t.pickType} />
                </SelectTrigger>
                <SelectContent position="popper">
                  {IncidentType.options
                    .filter((o) => o !== incident.type)
                    .map((o) => (
                      <SelectItem key={o} value={o}>
                        {m.incidentTypes[o]}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          {errors.type && <FieldError>{errors.type}</FieldError>}
        </FieldSet>

        <FieldSet data-invalid={errors.outcome ? true : undefined}>
          <FieldLegend variant="label">{t.outcome}</FieldLegend>
          {notCredible && <FieldDescription>{t.notCredibleNote}</FieldDescription>}
          <RadioGroup
            value={effectiveOutcome}
            onValueChange={(v) => setOutcome(v as ReviewOutcome)}
            className="gap-2"
            aria-invalid={errors.outcome ? true : undefined}
          >
            {ReviewOutcome.options.map((o) => (
              <Choice
                key={o}
                id={`${id}-o-${o}`}
                value={o}
                label={t.outcomeLabels[o]}
                description={t.outcomeHelp[o]}
                disabled={notCredible && o !== "dismiss"}
              />
            ))}
          </RadioGroup>
          {errors.outcome && <FieldError>{errors.outcome}</FieldError>}
        </FieldSet>

        {effectiveOutcome === "escalate" && (
          <Field data-invalid={errors.escalatedTo ? true : undefined}>
            <FieldLabel htmlFor={`${id}-to`}>{t.escalatedTo}</FieldLabel>
            <Input
              id={`${id}-to`}
              value={escalatedTo}
              maxLength={200}
              onChange={(e) => setEscalatedTo(e.target.value)}
              aria-invalid={errors.escalatedTo ? true : undefined}
              aria-describedby={`${id}-to-hint`}
            />
            <FieldDescription id={`${id}-to-hint`}>{t.escalatedToHint}</FieldDescription>
            {errors.escalatedTo && <FieldError>{errors.escalatedTo}</FieldError>}
          </Field>
        )}

        <Field data-invalid={errors.comment ? true : undefined}>
          <FieldLabel htmlFor={`${id}-comment`}>
            {effectiveOutcome === "dismiss" ? t.reason : t.comment}
          </FieldLabel>
          <Textarea
            id={`${id}-comment`}
            value={comment}
            maxLength={2000}
            rows={3}
            onChange={(e) => setComment(e.target.value)}
            aria-invalid={errors.comment ? true : undefined}
          />
          {errors.comment && <FieldError>{errors.comment}</FieldError>}
        </Field>

        <Button type="submit" size="lg" disabled={pending} className="w-full">
          {pending && <Spinner />}
          {pending ? t.submitting : t.submit}
        </Button>
      </FieldGroup>
    </form>
  );
}

function Choice({
  id,
  value,
  label,
  description,
  disabled,
}: {
  id: string;
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  // The whole tile is the hit area; the radio stays for keyboard and screen readers.
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-surface px-3 py-2.5 transition-colors hover:bg-line-soft has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary-50 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50"
    >
      <RadioGroupItem id={id} value={value} disabled={disabled} className="mt-0.5" />
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {description && <span className="block text-[13px] text-ink-2">{description}</span>}
      </span>
    </label>
  );
}
