import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { normalizeProfileUrl } from '../lib/profile-url';
import { readProfile } from '../lib/read-profile';

// Injected into the tab only when the user asks; its return value goes back to
// the side panel. It adds nothing to LinkedIn's page.
export default defineUnlistedScript(() => {
  const profileUrl = normalizeProfileUrl(location.href);
  return profileUrl ? { profileUrl, details: readProfile(document, profileUrl) } : null;
});
