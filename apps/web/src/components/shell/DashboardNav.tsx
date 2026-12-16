"use client";

import type { Role } from "@meridian/core";
import {
  IdCardIcon,
  InboxIcon,
  MapIcon,
  MessageCircleQuestionIcon,
  PlugIcon,
  ScrollTextIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/**
 * Only pages that exist, and only for roles that can use them. Evidence packs
 * live on each incident page (legal role).
 */
const items: { href: string; label: string; icon: LucideIcon; roles: readonly Role[] }[] = [
  {
    href: "/dashboard",
    label: "Incidents",
    icon: InboxIcon,
    roles: ["vetted_analyst", "legal", "volunteer", "admin"],
  },
  {
    href: "/dashboard/observers",
    label: "Observers",
    icon: IdCardIcon,
    roles: ["accreditation_officer"],
  },
  {
    href: "/dashboard/map",
    label: "Map",
    icon: MapIcon,
    roles: ["vetted_analyst", "legal", "volunteer", "admin"],
  },
  {
    href: "/dashboard/claims",
    label: "Voter claims",
    icon: MessageCircleQuestionIcon,
    roles: ["vetted_analyst", "admin"],
  },
  { href: "/dashboard/access-log", label: "Access log", icon: ScrollTextIcon, roles: ["admin"] },
  { href: "/dashboard/users", label: "Staff", icon: UsersIcon, roles: ["admin"] },
  {
    href: "/dashboard/integrations",
    label: "Integrations",
    icon: PlugIcon,
    roles: ["admin"],
  },
];

/**
 * The main navigation. "sidebar" is the desktop column; "bar" is the
 * scrollable row under the phone header.
 */
export function DashboardNav({ role, variant }: { role: Role; variant: "sidebar" | "bar" }) {
  const pathname = usePathname();
  const visible = items.filter((i) => i.roles.includes(role));
  // A single tab under the phone header says nothing the page title doesn't.
  if (visible.length === 0 || (variant === "bar" && visible.length < 2)) return null;

  return (
    <nav
      aria-label="Main"
      className={cn(
        variant === "sidebar"
          ? "flex flex-col gap-0.5"
          : "-mb-px flex gap-1 overflow-x-auto px-4 [scrollbar-width:none]",
      )}
    >
      {visible.map(({ href, label, icon: Icon }) => {
        const active = href === "/dashboard" ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-3 text-[15px] whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-primary",
              variant === "sidebar"
                ? "h-10 rounded-lg px-3"
                : "h-11 border-b-2 px-2 focus-visible:rounded-md",
              active
                ? variant === "sidebar"
                  ? "bg-primary-50 font-semibold text-primary-700"
                  : "border-primary font-semibold text-primary-700"
                : variant === "sidebar"
                  ? "text-ink-2 hover:bg-line-soft hover:text-ink"
                  : "border-transparent text-ink-2 hover:text-ink",
            )}
          >
            <Icon
              aria-hidden
              className={cn("size-[18px]", variant === "bar" && "hidden")}
              strokeWidth={active ? 2.25 : 1.75}
            />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
