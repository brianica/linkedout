# Contributing

```sh
npm install
npm run dev        # rebuilds as you edit
npm test
npm run typecheck
```

[docs/design.md](docs/design.md) explains how it fits together.

## Rules

- **Read LinkedIn only when the user asks.** No crawling, no queues, no background reading, nothing
  added to LinkedIn's pages.
- **Nothing leaves the browser** except to the user's own Google Drive, when they connect it. No
  analytics or other servers. A change to what is read, kept or sent needs
  [docs/privacy.md](docs/privacy.md) updated, and the first-run screen shown again (change `KEY` in
  `components/ConsentGate.tsx`).
- **No real people's data** in code, tests, issues or screenshots. `tests/fixtures/profile.html` is
  invented. A page you save to study LinkedIn's layout belongs in `samples/`, which git ignores.
- **Never edit a released database version** in `lib/db.ts`; add a new one.
