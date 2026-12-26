import { useEffect, useState, type ReactNode } from 'react';
import { PRIVACY_URL } from '../lib/links';

const KEY = 'accepted-terms';
const accepted = () => localStorage.getItem(KEY) === '1';

/** Says what is read and kept, and waits for a yes before anything runs. */
export function ConsentGate({ children }: { children: ReactNode }) {
  const [ok, setOk] = useState(accepted);

  // The side panel and the contacts tab answer together.
  useEffect(() => {
    const check = () => setOk(accepted());
    addEventListener('storage', check);
    return () => removeEventListener('storage', check);
  }, []);

  if (ok) return children;

  return (
    <main className="welcome">
      <h1>Before you start</h1>
      <p>
        MetNotes is your own notebook about people you meet. It is not made or endorsed by
        LinkedIn.
      </p>
      <ul>
        <li>
          <strong>What it keeps:</strong> the names, profile details and photos you save, and your
          notes, groups and other details.
        </li>
        <li>
          <strong>When it reads LinkedIn:</strong> only when you click <em>Fill from page</em> or{' '}
          <em>Refresh from page</em>. It also looks at the tab's address, to show whether you have
          saved that person.
        </li>
        <li>
          <strong>Where it goes:</strong> it stays in this browser. If you connect a Google Sheet,
          it is also copied to that Sheet in your own Drive, without photos. The developers receive
          nothing.
        </li>
        <li>
          <strong>Your LinkedIn account:</strong> LinkedIn's terms don't allow extensions that copy
          profile data, so reading a page could get your account restricted. You can type details
          in instead.
        </li>
      </ul>
      <p>
        <a href={PRIVACY_URL} target="_blank" rel="noreferrer">
          Privacy policy
        </a>
      </p>
      <button
        type="button"
        onClick={() => {
          localStorage.setItem(KEY, '1');
          setOk(true);
        }}
      >
        I agree, start using MetNotes
      </button>
    </main>
  );
}
