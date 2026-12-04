import { cva, type VariantProps } from "class-variance-authority";
import {
  CheckIcon,
  MinusIcon,
  ShieldAlertIcon,
  SquareDashedIcon,
  TriangleAlertIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Status is always colour + icon + word, never colour alone.
 * Saffron (the brand highlight) is never used for a status.
 */
const statusBadgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full py-1 pr-3 pl-2.5 text-[13px] leading-none font-semibold [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      kind: {
        pass: "bg-pass-soft text-pass",
        flag: "bg-flag-soft text-flag",
        inconclusive: "bg-inconclusive-soft text-inconclusive",
        multiWitness: "bg-primary-100 text-primary-700",
        duress: "bg-duress-soft text-duress",
        mock: "bg-mock-soft text-mock",
      },
    },
  },
);

export type StatusKind = NonNullable<VariantProps<typeof statusBadgeVariants>["kind"]>;

const meta: Record<StatusKind, { label: string; icon: LucideIcon }> = {
  pass: { label: "Pass", icon: CheckIcon },
  flag: { label: "Flag", icon: TriangleAlertIcon },
  inconclusive: { label: "Inconclusive", icon: MinusIcon },
  multiWitness: { label: "Multi-witness", icon: UsersIcon },
  duress: { label: "Duress", icon: ShieldAlertIcon },
  mock: { label: "Mock data", icon: SquareDashedIcon },
};

export interface StatusBadgeProps {
  kind: StatusKind;
  /** Override the word, e.g. "Possible screen replay". Keep it short. */
  children?: string;
  className?: string;
}

export function StatusBadge({ kind, children, className }: StatusBadgeProps) {
  const { label, icon: Icon } = meta[kind];
  return (
    <span data-slot="status-badge" className={cn(statusBadgeVariants({ kind }), className)}>
      <Icon aria-hidden="true" />
      {children ?? label}
    </span>
  );
}
