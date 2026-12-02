/** The meridian mark: a circle, its meridian line, and the saffron reference point. */
export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <circle cx="20" cy="20" r="17" fill="none" stroke="#173ca6" strokeWidth="3" />
      <line x1="20" y1="3" x2="20" y2="37" stroke="#173ca6" strokeWidth="3" />
      <circle cx="20" cy="20" r="5" fill="#f2a93b" />
    </svg>
  );
}
