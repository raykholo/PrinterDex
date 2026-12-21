# Mirrors

Whole-site mirrors of printer makers' servers. The **bytes live outside this repo** (on our storage plus
Internet Archive items); this folder holds only the manifests and the plan for each one.

| Mirror | Status | Size | Notes |
|---|---|---|---|
| [`lulzbot/`](lulzbot/README.md) | planned | ~330 GB | `devel.lulzbot.com` + `download.lulzbot.com`. Waiting on the storage choice. |
| [`railcore-docs/`](railcore-docs/README.md) | planned | small | Backup of railcore.org's docs. A backup, never a replacement. |

## How a mirror is made

```
MIRROR_ROOT=/path/to/storage tools/mirror.sh <name> <url> <manifest-folder>
```

- `tools/mirror.sh` runs a polite, resumable `wget --mirror` (2 MB/s, 1 s wait, honours robots.txt, never
  deletes), then `tools/manifest.mjs`.
- `tools/manifest.mjs` writes `manifest-<host>.tsv`: `path, size, sha256, retrieved, status, mtime`. Re-running
  hashes only new or changed files; files gone upstream stay listed as `missing`, taken-down files as `removed`.
- After a complete pass: upload to Internet Archive items (one per top-level folder for big trees) and record the
  item URLs in the mirror's README.
- Machine pages link the curated subset they need through their own `files.yaml` (with `storage: ia` URLs).
