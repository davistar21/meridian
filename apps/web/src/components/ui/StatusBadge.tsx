import type { ComponentType, SVGProps } from "react";
import { cx } from "./cx";
import { CheckIcon, DashIcon, MockIcon, PeopleIcon, ShieldIcon, WarningIcon } from "./icons";

/**
 * Status is always colour + icon + word, never colour alone.
 * Saffron (the brand secondary) is never used for a status.
 */
const kinds = {
  pass: { label: "Pass", icon: CheckIcon, className: "bg-pass-soft text-pass" },
  flag: { label: "Flag", icon: WarningIcon, className: "bg-flag-soft text-flag" },
  inconclusive: {
    label: "Inconclusive",
    icon: DashIcon,
    className: "bg-inconclusive-soft text-inconclusive",
  },
  multiWitness: {
    label: "Multi-witness",
    icon: PeopleIcon,
    className: "bg-primary-100 text-primary-700",
  },
  duress: { label: "Duress", icon: ShieldIcon, className: "bg-duress-soft text-duress" },
  mock: { label: "Mock data", icon: MockIcon, className: "bg-mock-soft text-mock" },
} satisfies Record<
  string,
  { label: string; icon: ComponentType<SVGProps<SVGSVGElement>>; className: string }
>;

export type StatusKind = keyof typeof kinds;

export interface StatusBadgeProps {
  kind: StatusKind;
  /** Override the word, e.g. "Possible screen replay". Keep it short. */
  children?: string;
  className?: string;
}

export function StatusBadge({ kind, children, className }: StatusBadgeProps) {
  const { label, icon: Icon, className: tone } = kinds[kind];
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full py-1 pr-3 pl-2.5 text-[13px] leading-none font-semibold",
        tone,
        className,
      )}
    >
      <Icon className="size-3.5 shrink-0" />
      {children ?? label}
    </span>
  );
}
