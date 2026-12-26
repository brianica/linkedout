# Chrome Web Store listing

Text for the developer dashboard. Images are in `docs/images/store-*.png` (1280×800, invented people).

## Product details

**Name:** MetNotes

**Summary** (from the manifest): Private notes, groups and contact details for people you meet, beside
LinkedIn. Not affiliated with LinkedIn.

**Category:** Productivity → Workflow & Planning. **Language:** English.

**Description:**

> Remember who you met.
>
> MetNotes is a private notebook about people, in a side panel beside their profile. Write down where
> and when you met, keep dated notes, sort people into your own groups and add their email or any
> field you like — whether or not you're connected.
>
> • Save the profile you're looking at, check the details, and add your own
> • Groups, with one-click suggestions from employers and school
> • Search and filter all your contacts on a full page
> • Import your LinkedIn Connections.csv without overwriting what you wrote
> • Optional two-way sync with a Google Sheet in your own Drive
> • Back up, restore or delete everything
>
> No MetNotes server, no account with us, no ads, no tracking. Free and open source:
> https://github.com/brianica/linkedout
>
> Please know: LinkedIn's terms don't allow extensions that copy profile data, and accounts using
> them can be restricted. MetNotes reads a profile only when you click. You can also type details in
> or import your own connections file.
>
> Not affiliated with or endorsed by LinkedIn.

**Official URL / Homepage:** https://github.com/brianica/linkedout
**Support URL:** https://github.com/brianica/linkedout/issues

## Privacy practices tab

**Single purpose:** Keep your own notes, groups and contact details about people, alongside their
LinkedIn profile.

**Permission justifications**

| Permission | Why |
|---|---|
| sidePanel | The interface is a side panel beside the profile. |
| scripting | When the user clicks Fill from page or Refresh from page, reads the open profile. |
| unlimitedStorage | Stops Chrome evicting the user's contacts and photos when disk space is low. |
| identity | Signs in to Google, only if the user turns on Google Sheet sync. |
| https://www.linkedin.com/* | Knows which profile is open, shows a ✓ for saved people, and reads the profile on click. |
| https://media.licdn.com/* | Downloads the saved person's profile photo. |

**Remote code:** No, everything is in the package.

**Data usage** (check against the dashboard's wording when you fill it in):

- Personally identifiable information: yes — names, emails and phone numbers of saved contacts.
- Website content: yes — profile details read on click.
- Web history: yes — the address of LinkedIn tabs is looked at, to show whether a person is saved.
- Everything else: no.

Tick all three certifications: no selling or transferring data outside the approved uses, no use
unrelated to the single purpose, no use for creditworthiness or lending.

**Privacy policy URL:** https://github.com/brianica/linkedout/blob/main/docs/privacy.md

## Note for the reviewer

> No account is needed. Click the toolbar icon to open the side panel, accept the first screen, then
> open any linkedin.com/in/ page and click "Fill from page". Google Sheet sync (All contacts → Google
> Sheet) is optional and uses only drive.file.
