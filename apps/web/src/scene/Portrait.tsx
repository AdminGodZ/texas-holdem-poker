/** Everyone at the table is one of eight masked strangers. It belongs to the seat, so all players see the same one. */
export function Portrait({ seat }: { seat: number }) {
  return (
    <span className="portrait" aria-hidden>
      <span style={{ backgroundPosition: `${((seat % 4) * 100) / 3}% ${Math.floor(seat / 4) * 100}%` }} />
    </span>
  );
}
