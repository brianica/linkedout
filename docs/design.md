# Design notes

## Goal

Keep what LinkedIn doesn't hold — where you met, your notes, your own categories — and show it at a
glance while you look at a profile. The data is the user's: it lives in their browser and, if they
like, their own Google Sheet.

## LinkedIn

- A profile is read only on a click (`lib/read-profile.ts`), injected into the active tab. Its class
  names are random, so the reader relies on tags, order, link addresses and a few labels, and returns
  nothing unless the page is provably the profile asked for.
- Nothing is crawled or queued, and no UI is added to LinkedIn's pages. The toolbar ✓ looks only at
  the tab's address.

## Data

IndexedDB (`lib/db.ts`) is what the extension reads and writes. Each person has our own `id`, because
profile links can change. Links are normalized to `https://www.linkedin.com/in/name` to catch
duplicates.

| Sheet tab | Columns |
|---|---|
| People | id, name, profile URL, headline, company, title, location, emails, phone, groups, met on, met where, connected on, connection, added on, created at, updated at, one per custom field |
| Notes | id, person id, person, date, note, updated at |
| Groups | id, name, description |
| Fields | id, name |

## Sync

`lib/reconcile.ts` compares three copies: local, Sheet, and what both held after the last sync.

| Situation | Result |
|---|---|
| Changed on one side only | Copied to the other |
| Same field changed on both | The extension's value wins; the Sheet's is logged on a Conflicts tab |
| Row added by hand | Gets an id and is imported |
| Row deleted in the Sheet | Moved to a recoverable trash in the extension |
| Many rows missing at once | Sync stops and asks |

Rows are matched by id, so sorting is safe. Values are written as plain text, so a note starting with
`=` isn't run as a formula. Access is `drive.file`: only files MetNotes created.

## Never overwrite

CSV import only fills empty fields. Restoring a backup only adds what is missing.

## Ideas not built

Follow-up reminders, job-change spotting, photo sync, a phone app.
