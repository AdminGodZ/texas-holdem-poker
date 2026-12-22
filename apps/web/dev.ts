import { createServer } from 'vite';

/** Start the browser-facing server only after the database and live tables are ready. */
export async function serveWeb(api: string, open: boolean) {
  const web = await createServer({
    root: import.meta.dirname,
    // Node watches imported files. The default loader creates and deletes a temporary
    // config module on each launch, which would trigger another restart.
    configLoader: 'native',
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      open: open ? 'http://localhost:5173/' : false,
      // Keep the original Host so the API can compare it with the page's origin.
      proxy: {
        '/api': { target: api, changeOrigin: false },
        '/socket.io': { target: api, changeOrigin: false, ws: true },
      },
    },
  });
  await web.listen();
  console.log("Texas Hold'em Poker is ready at http://localhost:5173/");
  return web;
}
