import type { SVGProps } from "react";

/** 24 px grid, 2 px stroke, rounded caps. Decorative by default (aria-hidden). */
type P = Omit<SVGProps<SVGSVGElement>, "d">;

function Icon({ d, ...props }: P & { d: string }) {
  return (
    <svg
      width="1em"
      height="1em"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d={d} />
    </svg>
  );
}

export const CheckIcon = (p: P) => <Icon d="M5 12l5 5L20 7" {...p} />;
export const WarningIcon = (p: P) => (
  <Icon
    d="M12 8v5M12 17h.01M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"
    {...p}
  />
);
export const DashIcon = (p: P) => <Icon d="M8 12h8" {...p} />;
export const PeopleIcon = (p: P) => (
  <Icon
    d="M17 20v-2a4 4 0 00-3-3.9M9 11a4 4 0 100-8 4 4 0 000 8zM3 20v-2a4 4 0 014-4h4a4 4 0 014 4v2"
    {...p}
  />
);
export const ShieldIcon = (p: P) => (
  <Icon d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7l8-4z" {...p} />
);
export const MockIcon = (p: P) => <Icon d="M4 4h16v16H4zM4 9h16" {...p} />;
export const CopyIcon = (p: P) => <Icon d="M9 9h11v11H9zM5 15V5a2 2 0 012-2h10" {...p} />;
export const OfflineIcon = (p: P) => (
  <Icon
    d="M2 2l20 20M8.5 16.5a5 5 0 017 0M5 13a10 10 0 014.2-2.5M12 20h.01M16.8 10.7A10 10 0 0119 13"
    {...p}
  />
);
export const InfoIcon = (p: P) => (
  <Icon d="M12 16v-5M12 8h.01M12 21a9 9 0 100-18 9 9 0 000 18z" {...p} />
);
export const SpinnerIcon = (p: P) => <Icon d="M12 3a9 9 0 109 9" className="animate-spin" {...p} />;
