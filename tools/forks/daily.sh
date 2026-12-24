#!/usr/bin/env bash
# Daily: bring every printermuseum fork and copy up to date. Run by the user timer printermuseum-sync on the archive host.
# COPIES_STORE=<ssh host:dir> is where the git mirrors of the plain copies live.
cd "$(dirname "$0")/../.." || exit 1
bad=0
timeout 3h python3 -I tools/forks/sync.py || bad=1
timeout 3h python3 -I tools/forks/copies.py mirrors/forks/copies.tsv "${COPIES_STORE:?set COPIES_STORE}" || bad=1
exit $bad
