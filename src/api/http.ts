export class LookupError extends Error {
  constructor(readonly kind: 'offline' | 'busy' | 'limit' | 'bad-key' | 'failed', message: string) { super(message); }
}

export async function getJson(url: string, headers: Record<string, string> = {}, timeoutMs = 10_000): Promise<{ status: number; body: unknown }> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: 'application/json', ...headers }, signal: abort.signal });
  } catch {
    throw new LookupError('offline', 'No connection to the food database.');
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 429) throw new LookupError('limit', 'Too many lookups for now.');
  if (res.status === 403) throw new LookupError('bad-key', 'The food database refused the request.');
  if (res.status >= 500) throw new LookupError('busy', 'The food database is not responding.');
  let body: unknown = null;
  try { body = await res.json(); } catch { /* handled below: a 404 may have no body */ }
  if (!res.ok && res.status !== 404) throw new LookupError('failed', `The food database returned an error (${res.status}).`);
  if (res.ok && body == null) throw new LookupError('failed', 'The food database sent an unreadable reply.');
  return { status: res.status, body };
}
