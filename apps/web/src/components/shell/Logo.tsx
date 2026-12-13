/**
 * The Meridian mark: a globe split on its meridian, the reference line, with
 * one saffron point fixed exactly on it. Evidence pinned to a place and time.
 * The light half is filled white so the mark holds on dark backgrounds too.
 */
export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <circle cx="20" cy="20" r="16.5" fill="#fff" stroke="#173ca6" strokeWidth="3" />
      <path d="M20 3.5a16.5 16.5 0 0 0 0 33z" fill="#173ca6" />
      <circle cx="20" cy="20" r="5" fill="#f2a93b" stroke="#fff" strokeWidth="2" />
    </svg>
  );
}
