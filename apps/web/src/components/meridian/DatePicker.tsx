"use client";

import { CalendarIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** "2027-01-16" ⇄ a local Date at midnight; the value never carries a time zone. */
function toDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : undefined;
}
function toIso(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export interface DatePickerProps {
  id: string;
  /** ISO date, YYYY-MM-DD. */
  value: string;
  onChange: (iso: string) => void;
  /** Earliest day that can be picked, ISO. */
  min?: string;
  disabled?: boolean;
  invalid?: boolean;
}

/** A button that opens a month calendar; shows the date written out in full. */
export function DatePicker({ id, value, onChange, min, disabled, invalid }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const selected = toDate(value);
  const earliest = min ? toDate(min) : undefined;
  const label = selected
    ? new Intl.DateTimeFormat("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(selected)
    : "";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          aria-invalid={invalid || undefined}
          className="h-11 w-full min-w-0 justify-start gap-2 font-normal"
        >
          <CalendarIcon className="size-4 text-ink-2" aria-hidden="true" />
          <span className="truncate">{label}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          {...(selected ? { selected, defaultMonth: selected } : {})}
          onSelect={(d) => {
            if (!d) return;
            onChange(toIso(d));
            setOpen(false);
          }}
          {...(earliest ? { disabled: { before: earliest } } : {})}
          className="[--cell-size:--spacing(10)]"
        />
      </PopoverContent>
    </Popover>
  );
}
