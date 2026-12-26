# MetNotes

A private contact manager that sits beside LinkedIn, as a Chrome side panel.

LinkedIn holds what people say about themselves. MetNotes holds what you know: where you met, your
notes, your own groups, their email or WeChat ID. You can save anyone, connected or not.

**MetNotes is an independent project. It is not affiliated with, endorsed by or sponsored by
LinkedIn. LinkedIn is a trademark of LinkedIn Corporation.**

![The side panel showing a saved person](docs/images/panel.png)

## Before you use it

LinkedIn's terms [don't allow extensions that copy profile data](https://www.linkedin.com/help/linkedin/answer/a1341387),
and say accounts that use them can be restricted. MetNotes reads a profile only when you click
**Fill from page** or **Refresh from page**, never crawls, and adds nothing to LinkedIn's pages.
That lowers the risk; it doesn't remove it. You can also type details in yourself, or import the
`Connections.csv` that LinkedIn gives you.

## What it does

- **Save a profile** from the open tab: name, headline, employer, location, photo and connection
  status, for you to check before saving. **Refresh from page** updates it later, with **Undo**.
- **Add what LinkedIn doesn't have:** where and when you met, dated notes, emails, phone, and fields
  you name yourself.
- **Groups,** with one-click suggestions from a profile's employers and school.
- **All contacts:** a full tab to search, filter, edit and add people by hand.
- **Import** LinkedIn's `Connections.csv`, with a preview. It only fills empty fields.
- **Google Sheet sync,** two ways, to a Sheet in your own Drive.
- **Backup, restore and delete** everything.
- A ✓ on the toolbar icon means the profile in your tab is saved.

There is no MetNotes server. Your contacts stay in your browser, and in your own Google Sheet if
you connect one. See the [privacy policy](docs/privacy.md).

![The contacts page](docs/images/contacts.png)

## Limits

- Chrome 116 or later. Google sign-in works in Google Chrome, not in other Chromium browsers.
- Reading a profile expects LinkedIn in English, and LinkedIn can change its pages at any time. The
  forms stay editable, so saving still works.
- Past employers are read only once **Experience** has loaded: scroll down to it first.
- Sync runs while the side panel or contacts page is open.
- Photos aren't copied to the Sheet. A backup includes them.

## Install from source

The Chrome Web Store listing isn't published yet. You need [Node.js](https://nodejs.org/) 22.22 or
later (or 24.15 or later).

```sh
git clone https://github.com/brianica/linkedout.git
cd linkedout
npm install
npm run build
```

In Chrome, open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and pick
`.output/chrome-mv3` (on a Mac, press Cmd+Shift+. in the file picker to show hidden folders). Click
the MetNotes icon to open the side panel.

After changing the code or pulling an update, run `npm run build` again and press the reload button
on the extension.

## Google Sheet setup

Only for source builds, and only if you want sync. In the
[Google Cloud console](https://console.cloud.google.com/):

1. Create a project.
2. Under **APIs & Services → Library**, enable **Google Sheets API** and **Google Drive API**.
3. Open **Google Auth Platform**, fill in the app name and your email, and choose **External**.
4. Under **Audience**, click **Publish app**. Left in "Testing", Google ends the sign-in after 7 days.
5. Under **Clients → Create client**, choose **Chrome Extension** and enter the Item ID
   `jmngjlpieapoaghpnlmdmngnoidafahm` (the ID of a source build).
6. Copy `.env.example` to `.env.local` and put the client ID after `WXT_GOOGLE_CLIENT_ID=`.

Then run `npm run build`, reload the extension, open **All contacts → Google Sheet** and click
**Connect Google Sheet**. If Google warns that the app isn't verified, it's your own app; continue
under **Advanced**.

### Editing the Sheet

- Edit any cell except `id`, `Created at`, `Updated at` and the note's `Person`. Sorting is safe.
- Add a person or note on a new row; leave `id` empty. For a note, `Person` can hold the name. Rows
  stay untouched until they have a name (or note text).
- A new column on **People** becomes a new field. Rename or delete fields and delete groups in the
  extension.
- Deleting a person or note row moves it to **Trash** on the contacts page. If many vanish at once,
  you're asked first.
- Dates are `YYYY-MM-DD`. A value that isn't accepted, or that lost to a change made here, is logged
  on the **Conflicts** tab.

On a second computer, connect and choose **Use "MetNotes contacts"** to share one Sheet.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [design notes](docs/design.md).

## Licence

[MIT](LICENSE).
