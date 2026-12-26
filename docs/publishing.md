# Publishing

Steps only the maintainer can do, in order.

## 1. GitHub

Commit and push. The repository is public, so a push publishes. Check what's included first:

```sh
git status
```

## 2. Chrome Web Store

Search the store and a trademark database for "MetNotes" before listing it.

1. Register a developer account in the [dashboard](https://chrome.google.com/webstore/devconsole)
   (one-time fee; turn on 2-Step Verification; verify the contact email).
2. Build the package:

   ```sh
   npm run zip
   ```

3. **New item**, upload `.output/metnotes-1.0.0-chrome.zip`. Don't submit yet. Copy the **Item ID**.

## 3. Google sign-in for the store version

The store version has its own ID, so it needs its own OAuth client.

1. In the same Google Cloud project: **Google Auth Platform → Clients → Create client → Chrome
   Extension**, with the store's Item ID.
2. Put it in `.env.local` as `WXT_GOOGLE_STORE_CLIENT_ID=…`.
3. Raise `version` in `package.json` (each upload needs a higher number), run `npm run zip` and upload
   the new package.
4. **Branding:** set the app name to MetNotes under **Google Auth Platform → Branding**. Google asks public apps that show a name or logo to pass
   [brand verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification):
   a homepage and privacy policy on a domain you can verify in Search Console. GitHub Pages can serve
   `docs/` (repository **Settings → Pages**, branch `main`, folder `/docs`), but Google's page doesn't
   say a `github.io` address is accepted; your own domain is the safer choice.

## 4. Listing

Fill in the dashboard from [store-listing.md](store-listing.md), add the images in `docs/images/`, and
submit for review.

## 5. Moving your own contacts

The store version is a separate extension and starts empty. In the version you use now:
**All contacts → Your data → Download backup**. In the store version: **Restore from backup**. Then
remove the unpacked one.

## Later releases

Raise `version`, run `npm test`, `npm run typecheck` and `npm run zip`, and upload the zip.
