#!/usr/bin/env bash
# Full LulzBot mirror, end to end, resumable: list each server (tools/list-remote.mjs), download every listed
# file (tools/fetch-listed.mjs), then hash it into the manifest (tools/manifest.mjs). Re-run to resume or refresh.
# MIRROR_ROOT is the folder whose lulzbot/ holds the archive; files missing there are downloaded again.
# The repo keeps each manifest as .tsv.xz (the plain .tsv is git-ignored): unpacked first, packed at the end.
#   MIRROR_ROOT=<storage> tools/mirror-lulzbot.sh
set -euo pipefail
root="${MIRROR_ROOT:?set MIRROR_ROOT}"; rate="${RATE:-10}"
repo="$(cd "$(dirname "$0")/.." && pwd)"; cd "$repo"
for host in download.lulzbot.com devel.lulzbot.com; do
  m="mirrors/lulzbot/manifest-$host.tsv"
  if [ ! -e "$m" ] && [ -e "$m.xz" ]; then xz -dk "$m.xz"; fi
done
for host in download.lulzbot.com devel.lulzbot.com; do
  m="mirrors/lulzbot/manifest-$host.tsv"; dest="$root/lulzbot/$host"
  echo "== $(date -Is) listing $host"
  node tools/list-remote.mjs "https://$host/" "$m" --wait 700
  echo "== $(date -Is) downloading $host → $dest"
  node tools/fetch-listed.mjs "$m" "https://$host/" "$dest" --rate "$rate" --wait 200
  echo "== $(date -Is) hashing $host"
  node tools/manifest.mjs "$dest" "$m"
done
echo "== $(date -Is) storing duplicate files once"
node tools/dedupe-mirror.mjs \
  mirrors/lulzbot/manifest-download.lulzbot.com.tsv "$root/lulzbot/download.lulzbot.com" \
  mirrors/lulzbot/manifest-devel.lulzbot.com.tsv "$root/lulzbot/devel.lulzbot.com"
xz -6kf mirrors/lulzbot/manifest-*.tsv
echo "== $(date -Is) all done"
