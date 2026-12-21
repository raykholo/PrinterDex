# Takedown requests

PrinterDex only re-hosts files that are openly licensed or that their maker offered publicly. If you hold the
rights to a file we archive and want it removed:

1. Open an issue titled `[takedown] <file>` (or email the maintainers listed in `.github/CODEOWNERS` via their
   GitHub profiles if the matter is private). Say which file and the basis of your claim.
2. A maintainer removes the bytes **within 72 hours of a credible request**, before discussing it: deleted from
   the repo, the release asset deleted, and the Internet Archive item's removal requested.
3. The manifest entry stays, with `status: removed` and a `removed_note` (date, and "rights holder request").
   Its sha256 stays, so the record of what existed is kept without the file itself.
4. Facts about the machine are not removed. Facts are not copyrightable, and they are the archive's purpose.

Git history still contains a removed repo-stored file. For a request that needs it gone from history too, the
maintainers rewrite history and force-push; say so in the request.
