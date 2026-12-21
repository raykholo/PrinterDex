<!-- Closes #<issue> (the issue where this data was worked out) -->

**What this adds or changes**

-

**Checks**

- [ ] Stock data only. Changes to a machine go in `mods/`, not in `machine.yaml`.
- [ ] Every new fact has a `confidence` and, unless it is `needs-source`, a source with a URL.
- [ ] Every file added under `files/` is listed in `files.yaml` with its licence and origin.
- [ ] No personal data (no emails, no addresses; credits only with the person's OK).
- [ ] `npm run validate` and `npm test` pass locally.

The **Data** check posts a table of what this changes in the archive.
