# RailCore documentation backup

**railcore.org is the reference.** This is a backup in case that site goes away; PrinterDex never replaces it,
and the RailCore brand page links railcore.org first. The RailCore project and its maintainers own RailCore.

- Status: planned. Nothing mirrored yet.
- Source: https://railcore.org/ (docs, build guides, BOM).
- How: `MIRROR_ROOT=<storage> tools/mirror.sh railcore-docs https://railcore.org/ railcore-docs`, which writes
  `manifest-railcore.org.tsv` here. Re-run monthly; the manifest shows what changed.
- Before the first run: coordinate with the RailCore maintainers (the RailCore session), and check the docs'
  licence so the backup can be republished if the site goes down. Until then the backup is private.
