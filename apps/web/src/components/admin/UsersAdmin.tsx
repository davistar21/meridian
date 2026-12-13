"use client";

import { CreateUserRequest, Role, type StaffCredentials, type StaffUser } from "@meridian/core";
import { useEffect, useId, useState, type FormEvent } from "react";
import { QrCode } from "@/components/accreditation/QrCode";
import { Banner, DetailsDialog, RowButton, rowClickable, StatusBadge } from "@/components/meridian";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api/endpoints";
import { fill, formatDateTime } from "@/lib/incidents/format";
import { cn } from "@/lib/utils";
import { getMessages } from "@/messages";

const m = getMessages();
const t = m.users;

type Created = { name: string; credentials: StaffCredentials };

/** Admin: list, create, change role, disable and enable staff accounts. */
export function UsersAdmin({ selfId }: { selfId: string }) {
  const [users, setUsers] = useState<StaffUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let current = true;
    api.users.list().then(
      (res) => current && setUsers(res.data.items),
      () => current && setError(t.loadFailed),
    );
    return () => {
      current = false;
    };
  }, [tick]);

  async function update(user: StaffUser, body: { role?: Role; disabled?: boolean }) {
    setError(null);
    setNotice(null);
    try {
      await api.users.update(user.id, body);
      if (body.role)
        setNotice(fill(t.roleChanged, { name: user.displayName, role: m.roles[body.role] }));
      setTick((n) => n + 1);
    } catch {
      setError(t.updateFailed);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section className="flex min-w-0 flex-col gap-3">
        {error && <Banner tone="error">{error}</Banner>}
        {notice && <Banner tone="info">{notice}</Banner>}
        {created && <CredentialsCard created={created} onDone={() => setCreated(null)} />}
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <Table aria-label={t.title}>
            <TableHeader>
              <TableRow>
                <TableHead>{t.name}</TableHead>
                <TableHead>{t.role}</TableHead>
                <TableHead>{t.status}</TableHead>
                <TableHead>{t.created}</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users === null
                ? [0, 1, 2].map((i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={5}>
                        <Skeleton className="h-6 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
                : users.map((u) => (
                    <UserRow key={u.id} user={u} self={u.id === selfId} onUpdate={update} />
                  ))}
            </TableBody>
          </Table>
        </div>
      </section>
      <CreateForm
        onCreated={(c) => {
          setCreated(c);
          setTick((n) => n + 1);
        }}
      />
    </div>
  );
}

function UserRow({
  user: u,
  self,
  onUpdate,
}: {
  user: StaffUser;
  self: boolean;
  onUpdate: (u: StaffUser, body: { role?: Role; disabled?: boolean }) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const disabled = u.disabledAt !== null;
  const status = (
    <StatusBadge kind={disabled ? "inconclusive" : "pass"}>
      {disabled ? t.disabled : t.active}
    </StatusBadge>
  );
  return (
    <TableRow data-testid="user-row" className={cn(rowClickable, disabled && "text-ink-2")}>
      <TableCell className="max-w-72">
        <RowButton label={fill(t.open, { name: u.displayName })} onClick={() => setOpen(true)}>
          <span className="block truncate font-medium">
            {u.displayName} {self && <Badge variant="outline">{t.you}</Badge>}
          </span>
          <span className="block truncate text-[13px] text-ink-2">{u.email}</span>
        </RowButton>
      </TableCell>
      <TableCell className="whitespace-nowrap">{m.roles[u.role]}</TableCell>
      <TableCell>{status}</TableCell>
      <TableCell className="text-sm whitespace-nowrap text-ink-2 tabular-nums">
        {formatDateTime(u.createdAt)}
      </TableCell>
      <TableCell>
        <DetailsDialog
          open={open}
          onOpenChange={setOpen}
          title={u.displayName}
          {...(self ? { description: t.selfNote } : {})}
          rows={[
            { label: t.email, value: u.email },
            {
              label: t.role,
              value: self ? (
                m.roles[u.role]
              ) : (
                <Select value={u.role} onValueChange={(v) => void onUpdate(u, { role: v as Role })}>
                  <SelectTrigger className="w-56" aria-label={`${t.role}: ${u.displayName}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    {Role.options.map((r) => (
                      <SelectItem key={r} value={r}>
                        {m.roles[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ),
            },
            { label: t.status, value: status },
            { label: t.created, value: formatDateTime(u.createdAt) },
          ]}
        >
          {!self && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant={disabled ? "outline" : "destructive"}>
                  {disabled ? t.enable : t.disable}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    {fill(disabled ? t.confirmEnable : t.confirmDisable, { name: u.displayName })}
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    {disabled ? t.confirmEnableBody : t.confirmDisableBody}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t.cancel}</AlertDialogCancel>
                  <AlertDialogAction
                    variant={disabled ? "default" : "destructive"}
                    onClick={() => void onUpdate(u, { disabled: !disabled })}
                  >
                    {disabled ? t.enable : t.disable}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </DetailsDialog>
      </TableCell>
    </TableRow>
  );
}

type Errors = Partial<Record<"name" | "email" | "role", string>>;

function CreateForm({ onCreated }: { onCreated: (c: Created) => void }) {
  const id = useId();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role | "">("");
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    setFailure(null);
    const parsed = CreateUserRequest.safeParse({
      displayName: name,
      email,
      role: role || undefined,
    });
    const next: Errors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const f = issue.path[0];
        if (f === "displayName") next.name = t.missing.name;
        if (f === "email") next.email = t.missing.email;
        if (f === "role") next.role = t.missing.role;
      }
    }
    setErrors(next);
    if (!parsed.success) return;
    setPending(true);
    try {
      const res = await api.users.create(parsed.data);
      onCreated({ name: res.data.user.displayName, credentials: res.data.credentials });
      setName("");
      setEmail("");
      setRole("");
    } catch {
      setFailure(t.createFailed);
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-busy={pending}
      className="h-fit rounded-xl border border-line bg-surface p-4"
    >
      <FieldGroup className="gap-4">
        <h2 className="font-serif text-xl font-semibold">{t.add}</h2>
        {failure && <Banner tone="error">{failure}</Banner>}
        <Field data-invalid={errors.name ? true : undefined}>
          <FieldLabel htmlFor={`${id}-name`}>{t.name}</FieldLabel>
          <Input
            id={`${id}-name`}
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={errors.name ? true : undefined}
          />
          {errors.name && <FieldError>{errors.name}</FieldError>}
        </Field>
        <Field data-invalid={errors.email ? true : undefined}>
          <FieldLabel htmlFor={`${id}-email`}>{t.email}</FieldLabel>
          <Input
            id={`${id}-email`}
            type="email"
            value={email}
            autoComplete="off"
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={errors.email ? true : undefined}
          />
          {errors.email && <FieldError>{errors.email}</FieldError>}
        </Field>
        <Field data-invalid={errors.role ? true : undefined}>
          <FieldLabel htmlFor={`${id}-role`}>{t.role}</FieldLabel>
          <Select value={role} onValueChange={(v) => setRole(v as Role)}>
            <SelectTrigger
              id={`${id}-role`}
              className="w-full"
              aria-invalid={errors.role ? true : undefined}
            >
              <SelectValue placeholder={t.pickRole} />
            </SelectTrigger>
            <SelectContent position="popper">
              {Role.options.map((r) => (
                <SelectItem key={r} value={r}>
                  {m.roles[r]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.role && <FieldError>{errors.role}</FieldError>}
        </Field>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner />}
          {pending ? t.creating : t.create}
        </Button>
      </FieldGroup>
    </form>
  );
}

/** One-time credentials, held only in component state until "Done". */
function CredentialsCard({ created, onDone }: { created: Created; onDone: () => void }) {
  const c = created.credentials;
  return (
    <section
      className="flex flex-col gap-3 rounded-xl border-2 border-saffron bg-surface p-4"
      data-testid="credentials-card"
      aria-labelledby="creds-title"
    >
      <h2 id="creds-title" className="font-serif text-xl font-semibold">
        {fill(t.credsTitle, { name: created.name })}
      </h2>
      <Banner tone="info">{t.credsWarn}</Banner>
      <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
        <QrCode value={c.otpauthUrl} label={t.totpQr} size={160} />
        <div className="flex min-w-0 flex-col gap-2">
          <Secret label={t.password} value={c.password} />
          <Secret label={t.totp} value={c.totpSecret} />
        </div>
      </div>
      <Button variant="outline" className="self-start" onClick={onDone}>
        {t.done}
      </Button>
    </section>
  );
}

/** Shown exactly as typed: no grouping spaces, selectable in one click. */
function Secret({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted px-3 py-2">
      <div className="text-xs font-semibold tracking-wide text-ink-2 uppercase">{label}</div>
      <code className="block font-mono text-sm break-all select-all">{value}</code>
    </div>
  );
}
