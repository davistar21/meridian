"use client";

import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";
import { SpinnerIcon } from "./icons";

const variants = {
  primary: "bg-primary text-white hover:bg-primary-700 disabled:bg-primary-300",
  secondary: "border-[1.5px] border-ink bg-surface text-ink hover:bg-line-soft",
  quiet: "border border-line bg-surface text-ink hover:bg-line-soft",
  ink: "bg-ink text-white hover:bg-ink-2",
  danger: "border border-duress bg-surface text-duress hover:bg-duress-soft",
} as const;

const sizes = {
  md: "h-10 px-4 text-sm rounded-input",
  /** Phone primary actions: 56 px tall, easy with one thumb. */
  lg: "h-14 px-6 text-base rounded-[12px]",
} as const;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  /** Shows a spinner and blocks clicks without disabling focus. */
  loading?: boolean;
}

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  type = "button",
  className,
  children,
  onClick,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      aria-busy={loading || undefined}
      onClick={loading ? (e) => e.preventDefault() : onClick}
      className={cx(
        "inline-flex items-center justify-center gap-2 font-semibold transition-colors",
        "disabled:cursor-not-allowed",
        variants[variant],
        sizes[size],
        loading && "cursor-progress",
        className,
      )}
      {...rest}
    >
      {loading && <SpinnerIcon />}
      {children}
    </button>
  );
}
