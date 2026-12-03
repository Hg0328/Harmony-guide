/** CSS colour for part `i` (wraps after four; the app supports 2–4 singers). */
export function partColor(i: number): string {
  return `var(--part-${(i % 4) + 1})`;
}
