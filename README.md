# PrinterDex: 3D Printer Archives

An open, structured archive of 3D printers, **stock first**, with every fact sourced. Data first: YAML in
`brands/`, exported as a versioned JSON API that any UI can read.

- [`SPEC.md`](SPEC.md): what this is and the decisions so far
- [`CONTRIBUTING.md`](CONTRIBUTING.md): issue → pull request → merge, and the data rules
- [`docs/API.md`](docs/API.md): the JSON API (v1) the UI reads
- [`brands/printrbot/simple-pro/`](brands/printrbot/simple-pro/): the worked example

```
npm ci && npm run validate && npm test && npm run export   # → build/api/v1
```

Data: CC BY-SA 4.0 · code: MIT · archived files keep their own licences. Prototype look:
[`prototype/printrbot-simple-pro.html`](prototype/printrbot-simple-pro.html) (a throwaway).
