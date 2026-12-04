import { cva } from "class-variance-authority";
import {
  InfoIcon,
  ShieldAlertIcon,
  SquareDashedIcon,
  TriangleAlertIcon,
  WifiOffIcon,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const bannerVariants = cva(
  "flex items-start gap-3 rounded-xl px-4 py-3 text-sm [&>svg]:mt-0.5 [&>svg]:size-5 [&>svg]:shrink-0",
  {
    variants: {
      tone: {
        info: "bg-primary-50 text-primary-700",
        offline: "bg-muted text-ink-2",
        error: "bg-flag-soft text-flag",
        duress: "bg-duress-soft text-duress",
        mock: "border-[1.5px] border-dashed border-mock bg-mock-soft text-mock",
      },
    },
  },
);

type Tone = "info" | "offline" | "error" | "duress" | "mock";

const tones: Record<Tone, { icon: LucideIcon; role: "status" | "alert" }> = {
  info: { icon: InfoIcon, role: "status" },
  offline: { icon: WifiOffIcon, role: "status" },
  error: { icon: TriangleAlertIcon, role: "alert" },
  duress: { icon: ShieldAlertIcon, role: "alert" },
  mock: { icon: SquareDashedIcon, role: "status" },
};

export interface BannerProps {
  tone: Tone;
  title?: string;
  children: ReactNode;
  className?: string;
}

/**
 * Meridian's status banner (offline, duress, mock data...). Errors and duress
 * interrupt screen readers; the rest don't. For generic notices use shadcn's Alert.
 */
export function Banner({ tone, title, children, className }: BannerProps) {
  const { icon: Icon, role } = tones[tone];
  return (
    <div data-slot="banner" role={role} className={cn(bannerVariants({ tone }), className)}>
      <Icon aria-hidden="true" />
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
    <div
      data-slot="mock-outline"
      className="relative rounded-2xl border-[1.5px] border-dashed border-mock p-1"
    >
      <span className="absolute -top-3 left-3 inline-flex items-center gap-1 rounded-full bg-mock-soft px-2 py-0.5 text-[11.5px] font-semibold text-mock">
        <SquareDashedIcon aria-hidden="true" className="size-3" />
        Mock data
      </span>
      {children}
    </div>
  );
}
