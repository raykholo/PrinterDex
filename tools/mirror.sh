#!/usr/bin/env bash
# Polite, resumable mirror of one website into MIRROR_ROOT/<name>/, then its manifest.
#   MIRROR_ROOT=/path/to/storage tools/mirror.sh lulzbot-devel https://devel.lulzbot.com/ lulzbot
#   MIRROR_ROOT=/path/to/storage tools/mirror.sh railcore-docs https://railcore.org/ railcore-docs
# The third argument names the manifest folder under mirrors/ (default: the name).
# Rate-limited (default 2 MB/s, 1 s between requests), honours robots.txt, never deletes local files, and
# picks up where it stopped. The bytes stay on MIRROR_ROOT; only the manifest goes in this repo.
set -euo pipefail
name="${1:?name}"; url="${2:?url}"; manifest_dir="${3:-$1}"
root="${MIRROR_ROOT:?set MIRROR_ROOT to the storage the mirror lives on}"
rate="${RATE:-2m}"; wait_s="${WAIT:-1}"
dest="$root/$name"; mkdir -p "$dest"
repo="$(cd "$(dirname "$0")/.." && pwd)"
host="$(printf '%s' "$url" | sed -E 's#^https?://([^/]+).*#\1#')"
log="$dest/.wget-$(date +%Y%m%d-%H%M%S).log"
echo "mirroring $url → $dest (limit $rate, wait ${wait_s}s, log $log)"
(cd "$dest" && wget --mirror --no-parent --continue --no-host-directories \
  --limit-rate="$rate" --wait="$wait_s" --random-wait \
  --user-agent="PrinterDex archive mirror (+https://github.com/raykholo/PrinterDex)" \
  --reject-regex '(\?C=[NMSD];O=[AD])' \
  --directory-prefix="$host" "$url" -o "$log") || rc=$?
# (Runs inside $dest with a relative prefix: wget2, Fedora's wget, mishandles an absolute --directory-prefix.)
# wget exits 8 when some URLs 404; that is normal for an old site. Anything else is a real failure.
if [ "${rc:-0}" -ne 0 ] && [ "${rc:-0}" -ne 8 ]; then echo "wget failed ($rc); see $log"; exit "$rc"; fi
mkdir -p "$repo/mirrors/$manifest_dir"
node "$repo/tools/manifest.mjs" "$dest/$host" "$repo/mirrors/$manifest_dir/manifest-$host.tsv"
