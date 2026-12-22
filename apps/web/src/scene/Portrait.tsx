/** Each square of the illustrated cast covers one third of the atlas on each axis.
 * Absolute seats keep portraits consistent for everyone watching the same hand. */
export function Portrait({ seat }: { seat: number }) {
  const index = [0, 3, 1, 6, 2, 8, 4, 7][seat] ?? 5;
  return (
    <span className="portrait" aria-hidden>
      <span style={{ backgroundPosition: `${(index % 3) * 50}% ${Math.floor(index / 3) * 50}%` }} />
    </span>
  );
}
