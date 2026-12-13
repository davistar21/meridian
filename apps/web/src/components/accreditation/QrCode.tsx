import QR from "qrcode";

/**
 * A QR code drawn as plain SVG rectangles (no innerHTML, no canvas), so it
 * works under the strict CSP and stays sharp when printed or projected.
 */
export function QrCode({
  value,
  label,
  size = 240,
}: {
  value: string;
  label: string;
  size?: number;
}) {
  const { modules } = QR.create(value, { errorCorrectionLevel: "M" });
  const n = modules.size;
  const quiet = 4;
  const cells: string[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (modules.get(y, x)) cells.push(`M${x + quiet} ${y + quiet}h1v1h-1z`);
    }
  }
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${n + quiet * 2} ${n + quiet * 2}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      // Shrinks to fit a narrow column; never grows past `size`.
      className="h-auto max-w-full rounded-lg bg-white"
    >
      <rect width="100%" height="100%" fill="#fff" />
      <path d={cells.join("")} fill="#000" />
    </svg>
  );
}
