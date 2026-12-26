export class GoogleError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** A signed-in call to a Google API. Tests swap in a fake. */
export type Request = <T>(url: string, init?: { method?: string; body?: unknown }) => Promise<T>;

/** With `interactive`, Chrome may show Google's sign-in and permission windows. */
export async function signIn(interactive: boolean): Promise<string> {
  const result = await chrome.identity.getAuthToken({ interactive });
  if (!result.token) throw new Error('Sign in to Google again');
  return result.token;
}

export const googleRequest: Request = async (url, init = {}) => {
  for (let attempt = 1; ; attempt++) {
    const token = await signIn(false);
    const response = await fetch(url, {
      method: init.method ?? 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    // Chrome can hand out a token Google no longer accepts: drop it and retry once.
    if (response.status === 401 && attempt === 1) {
      await chrome.identity.removeCachedAuthToken({ token });
      continue;
    }
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new GoogleError(
        response.status,
        body?.error?.message ?? `Google answered ${response.status}`,
      );
    }
    return response.json();
  }
};
