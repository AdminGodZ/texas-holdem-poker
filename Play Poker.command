#!/bin/zsh
# Double-click from Finder. An already running game keeps its tables and sessions.
set -e
cd "${0:A:h}"
if curl --noproxy '*' -fsS --max-time 2 http://127.0.0.1:5173/api/health 2>/dev/null | grep -q '"ok":true'; then
  open http://localhost:5173/
  exit 0
fi
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 24 ? 1 : 0)'; then
  echo 'Install Node.js 24 or newer to play.'
  exit 1
fi
if [[ ! -x node_modules/.bin/vite ]]; then npm ci; fi
echo 'Keep this window open while playing. Press Control-C to stop the game.'
exec npm run play
