/** Waking up a little early makes sure the right screen refresh is not missed. */
const HEAD_START_MS = 4;

/**
 * Draws again and again with at least `gap()` milliseconds in between, until the returned function is called.
 * It sleeps between frames. Asking for every frame and skipping most of them would keep the whole page busy,
 * because the browser then also updates every running animation each time.
 */
export function startLoop(draw: (time: number) => void, gap: () => number): () => void {
  let frame = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const next = () => {
    frame = requestAnimationFrame((time) => {
      draw(time);
      const rest = gap() - HEAD_START_MS;
      if (rest > 0) timer = setTimeout(next, rest);
      else next();
    });
  };
  next();
  return () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
  };
}
