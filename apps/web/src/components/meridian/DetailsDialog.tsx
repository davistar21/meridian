"use client";

import type { ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export interface DetailRow {
  label: string;
  value: ReactNode;
  /** Fingerprints and IDs: monospace, wrapped anywhere. */
  mono?: boolean;
}

export interface DetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  rows: DetailRow[];
  /** Actions for this row (buttons, links), shown under the details. */
  children?: ReactNode;
}

/** The full record behind a table row, which shows only a shortened version. */
export function DetailsDialog({
  open,
  onOpenChange,
  title,
  description,
  rows,
  children,
}: DetailsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl">{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
          {rows.map((r) => (
            <div key={r.label} className="contents">
              <dt className="text-sm text-ink-2">{r.label}</dt>
              <dd className={cn("text-[15px]", r.mono && "font-mono text-[13px] break-all")}>
                {r.value}
              </dd>
            </div>
          ))}
        </dl>
        {children && <div className="flex flex-wrap gap-2 pt-2">{children}</div>}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Makes a whole table row open its details: a real button in the first cell
 * (for keyboards and screen readers) whose hit area stretches over the row.
 * The row needs `relative` and the hover classes from `rowClickable`.
 */
export function RowButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-md focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
    >
      {children}
    </button>
  );
}

export const rowClickable = "relative cursor-pointer hover:bg-line-soft";
