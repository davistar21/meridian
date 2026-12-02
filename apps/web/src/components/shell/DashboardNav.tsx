"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

const items = [
  { href: "/dashboard", label: "Incidents" },
  { href: "/dashboard/observers", label: "Observers" },
  { href: "/dashboard/evidence", label: "Evidence" },
  { href: "/dashboard/access-log", label: "Access log" },
  { href: "/dashboard/admin", label: "Admin" },
] as const;

export function DashboardNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-wrap gap-1">
      {items.map((item) => {
        const active =
          item.href === "/dashboard" ? pathname === item.href : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "rounded-lg px-3 py-2 text-sm",
              active
                ? "bg-primary-100 font-semibold text-primary-700 shadow-[inset_0_-3px_0_var(--color-secondary)]"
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
