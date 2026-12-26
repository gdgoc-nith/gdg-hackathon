#!/bin/bash
# Build the site for the web into dist/: only the files the site needs (not the
# examples, docs or tools), its modules minified, and every text file also as a
# gzip copy (and a Brotli one when `brotli` is installed) for servers that can
# send them as they are (Caddy `precompressed`, Nginx `gzip_static`). The
# source files stay as they are, readable.
# Usage: tools/build.sh [--deploy]
#   --deploy   also rsync dist/ to $DEPLOY_TARGET (e.g. user@host:/var/www/site/)
# Needs Node.js (npx) to minify; without it the modules are copied unminified.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/dist"
rm -rf "$out" && mkdir -p "$out"
for item in index.html _headers home.config.js homecraft.json world site assets engine vendor; do
  [ -e "$root/$item" ] && cp -R "$root/$item" "$out/"
done
find "$out" -name .DS_Store -delete
# Keep the original artwork, raw team photos and superseded video exports out of the deploy.
rm -f "$out"/assets/{hero-bg,hero-mobile,hero-title,echoes-bg,echoes-mobile}.png \
  "$out"/assets/branding/"Voxel GDG Signboard Adventure.png" \
  "$out"/assets/hero/bg-{wide,tall}.{mp4,webm,webp} \
  "$out"/assets/team/*.{jpg,JPG,jpeg}

# Minify every module that isn't minified already (three.js ships .min.js). The
# target is the oldest browsers the import map already needs, so minifying
# never adds syntax they lack; the pinned version keeps the output stable.
if command -v npx >/dev/null; then
  (cd "$out" && find . -name '*.js' ! -name '*.min.js' -print0 |
    xargs -0 npx --yes esbuild@0.25.10 --minify --charset=utf8 --format=esm \
      --target=chrome89,edge89,firefox108,safari16.4,ios16.4 \
      --outdir=. --outbase=. --allow-overwrite --log-level=warning)
  # Collapse the page and footer dependency chains for HTTP/1.1 hosting.
  # Keep shared modules, vendor libraries and import.meta.url entry points
  # at their original URLs, including the worker's non-import-map Three.js.
  # The 3D modules stay separate: bundled, their static import of Three.js
  # moves to the top of page.js, and phones wait for it before they show anything.
  for entry in site/page.js site/pv/end/EndWorld.js; do
    (cd "$out" && npx --yes esbuild@0.25.10 "$entry" --outfile="$entry" \
      --bundle --packages=external --format=esm --minify --charset=utf8 \
      '--external:./vendor/*' --external:./site/register.js --external:./site/achievement.js \
      --external:./site/pv/scroll.js --external:./site/pv/signals.js --external:./site/pv/ending.js \
      --external:./site/pv/mascot.js --external:./site/pv/trophy.js --external:./site/pv/mobile3d.js --external:./site/pv/end/EndDimensionScene.js \
      --target=chrome89,edge89,firefox108,safari16.4,ios16.4 \
      --allow-overwrite --log-level=warning)
  done
  sed '/\/\/ Unbundled page modules/,/\/\/ End unbundled page modules/d' "$root/index.html" > "$out/index.html"
  (cd "$out" && find . -name '*.css' ! -name '*.min.css' -print0 |
    xargs -0 npx --yes esbuild@0.25.10 --minify --charset=utf8 \
      --target=chrome89,edge89,safari16 \
      --outdir=. --outbase=. --allow-overwrite --log-level=warning)
else
  echo 'npx not found: modules copied unminified' >&2
fi

# Same input, same output: gzip -n leaves out the name and time, and each copy
# takes its source's mtime, so unchanged files upload as unchanged.
find "$out" -type f \( -name '*.html' -o -name '*.css' -o -name '*.js' -o -name '*.json' -o -name '*.svg' \) -size +255c |
while read -r f; do
  gzip -9 -n -c "$f" > "$f.gz"; touch -r "$f" "$f.gz"
  if command -v brotli >/dev/null; then brotli -q 11 -c "$f" > "$f.br"; touch -r "$f" "$f.br"; fi
done
echo "built $out ($(du -sh "$out" | cut -f1))"

if [ "${1:-}" = --deploy ]; then
  : "${DEPLOY_TARGET:?set DEPLOY_TARGET, e.g. user@host:/var/www/site/}"
  rsync -az --delete "$out/" "$DEPLOY_TARGET"
  echo "deployed to $DEPLOY_TARGET"
fi
