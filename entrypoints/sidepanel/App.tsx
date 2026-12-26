import { useAutoSync } from '../../components/useAutoSync';
import { useBadges } from '../../components/useBadges';
import { useLive } from '../../components/useLive';
import { db } from '../../lib/db';
import { syncStatus } from '../../lib/sync';
import { ProfileForm } from './ProfileForm';
import { useActiveProfileUrl } from './useActiveProfileUrl';

export function App() {
  useAutoSync();
  useBadges();
  const [status] = useLive(() => syncStatus(db), []);
  const profileUrl = useActiveProfileUrl();

  return (
    <main>
      <header>
        <h1>MetNotes</h1>
        <a href="/contacts.html" target="_blank">
          All contacts
        </a>
      </header>
      {status && status.state !== 'ok' && (
        <p role="alert">Google Sheet sync has stopped. Open All contacts → Google Sheet.</p>
      )}
      {profileUrl && <ProfileForm key={profileUrl} profileUrl={profileUrl} />}
      {profileUrl === null && <p>Open a LinkedIn profile to save it.</p>}
    </main>
  );
}
