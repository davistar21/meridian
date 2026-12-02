import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";
import { InfoIcon, MockIcon, OfflineIcon, ShieldIcon, WarningIcon } from "./icons";

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx("rounded-card border border-line bg-surface p-5", className)} {...rest} />
  );
}

const bannerTones = {
  info: { icon: InfoIcon, className: "bg-primary-50 text-primary-700", role: "status" },
  offline: { icon: OfflineIcon, className: "bg-line-soft text-ink-2", role: "status" },
  error: { icon: WarningIcon, className: "bg-flag-soft text-flag", role: "alert" },
  duress: { icon: ShieldIcon, className: "bg-duress-soft text-duress", role: "alert" },
  mock: {
    icon: MockIcon,
    className: "border-[1.5px] border-dashed border-mock bg-mock-soft text-mock",
    role: "status",
  },
} as const;

export interface BannerProps {
  tone: keyof typeof bannerTones;
  title?: string;
  children: ReactNode;
  className?: string;
}

/** Inline message. Errors and duress interrupt screen readers; the rest don't. */
export function Banner({ tone, title, children, className }: BannerProps) {
  const { icon: Icon, className: toneClass, role } = bannerTones[tone];
  return (
    <div
      role={role}
      className={cx("flex items-start gap-3 rounded-card px-4 py-3 text-sm", toneClass, className)}
    >
      <Icon className="mt-0.5 size-5 shrink-0" />
      <div className="leading-relaxed">
        {title && <strong className="mr-1 font-semibold">{title}</strong>}
        {children}
      </div>
    </div>
  );
}

/**
 * Wraps any panel showing mock data (ours, or the backend's x-meridian-mock)
 * in a dashed violet outline, so nobody demos fake numbers as real.
 */
export function MockOutline({ mocked, children }: { mocked: boolean; children: ReactNode }) {
  if (!mocked) return <>{children}</>;
  return (
    <div className="relative rounded-card border-[1.5px] border-dashed border-mock p-1">
      <span className="absolute -top-3 left-3 inline-flex items-center gap-1 rounded-full bg-mock-soft px-2 py-0.5 text-[11.5px] font-semibold text-mock">
        <MockIcon className="size-3" />
        Mock data
      </span>
      {children}
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <p className="text-base font-semibold text-ink">{title}</p>
      {children && <p className="max-w-sm text-sm text-ink-2">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cx("animate-pulse rounded-input bg-line-soft", className)} />
  );
}
