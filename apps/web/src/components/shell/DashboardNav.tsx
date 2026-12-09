"use client";

import type { Role } from "@meridian/core";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/**
 * Only pages that exist, and only for roles that can use them. Evidence packs
 * live on each incident page (legal role).
 */
const items: { href: string; label: string; roles: readonly Role[] }[] = [
  {
    href: "/dashboard",
    label: "Incidents",
    roles: ["vetted_analyst", "legal", "volunteer", "admin"],
  },
  { href: "/dashboard/observers", label: "Observers", roles: ["accreditation_officer"] },
  {
    href: "/dashboard/map",
    label: "Map",
    roles: ["vetted_analyst", "legal", "volunteer", "admin"],
  },
  { href: "/dashboard/access-log", label: "Access log", roles: ["admin", "legal"] },
  { href: "/dashboard/users", label: "Staff", roles: ["admin"] },
];

export function DashboardNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const visible = items.filter((i) => i.roles.includes(role));
  if (visible.length < 2) return null;
  return (
    <nav aria-label="Main" className="-mx-1 flex gap-1 overflow-x-auto px-1">
      {visible.map((item) => {
        const active =
          item.href === "/dashboard" ? pathname === item.href : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "shrink-0 rounded-lg px-3 py-2 text-sm whitespace-nowrap",
              active
                ? "bg-primary-100 font-semibold text-primary-700 shadow-[inset_0_-3px_0_var(--color-saffron)]"
                : "text-ink hover:bg-line-soft",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
