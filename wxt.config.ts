import { defineConfig } from 'wxt';

// `npm run zip` makes the package for the Chrome Web Store. It builds into its
// own folder, so the unpacked extension you are using keeps its ID and data.
const store = process.argv.includes('zip');

export default defineConfig({
  ...(store && { outDirTemplate: 'store' }),
  modules: ['@wxt-dev/module-react'],
  // A function, so that .env.local has been loaded by the time it runs.
  manifest: () => {
    // Sheets sync needs an OAuth client, and each extension ID needs its own.
    const clientId = store
      ? import.meta.env.WXT_GOOGLE_STORE_CLIENT_ID
      : import.meta.env.WXT_GOOGLE_CLIENT_ID;
    // Public key: keeps an unpacked build's ID, and so its local database, the
    // same wherever the folder is loaded from. The store gives its own ID and
    // refuses a first upload that has a key.
    const key = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAv0yThjVpEZ0zkpyols9wM9sWo6gX0Q58gP8Endir8dX8QV6p74291IVlZwEwrK56apyXH8U23P7VdiSOfZkppQcczLsZTmEaXm9+v8jM/HvCGYzcUxoWyYkNwxhW+4B0XhxXwT73CTLwVlRLlkv09UGSkRpeOH9rP0JkwpSVxkE0M31BeldlUI17VYWhxQOCOOhTwzlWqe1ILw+08jfibkRSY67NLVsMrL4tjzhcV/zeyyih99U0lXt8bmBmb1AjDZlXuYYbBm4SZrrDBSGwHeHfF6d8tUCu8ESXxD/LU0XBakoTkq2q2cjg34r62potDJ8s1lXAzm08IbNO7rG5AwIDAQAB';

    return {
      name: 'MetNotes',
      // The store's summary line: 132 characters at most.
      description:
        'Private notes, groups and contact details for people you meet, beside LinkedIn. Not affiliated with LinkedIn.',
      ...(!store && { key }),
      minimum_chrome_version: '116',
      // unlimitedStorage stops Chrome from evicting the database when disk is low.
      permissions: ['sidePanel', 'scripting', 'unlimitedStorage', 'identity'],
      // media.licdn.com is where profile photos are downloaded from.
      host_permissions: ['https://www.linkedin.com/*', 'https://media.licdn.com/*'],
      action: { default_title: 'Open MetNotes' },
      ...(clientId && {
        oauth2: {
          client_id: clientId,
          // Only the files MetNotes creates, never the rest of your Drive.
          scopes: ['https://www.googleapis.com/auth/drive.file'],
        },
      }),
    };
  },
});
