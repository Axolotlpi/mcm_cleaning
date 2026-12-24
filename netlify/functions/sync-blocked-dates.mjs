import { isDeepStrictEqual } from 'node:util';
import { createClient } from '@sanity/client';
import { mergeBlockedDates, parseBlockedDates } from '../lib/blockedDates.mjs';

const DOCUMENT_ID = 'contactPage';

async function fetchFeed(url, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(url, { signal: AbortSignal.timeout(10000) });
  } catch {
    // The URL may be a secret calendar address, so never surface the raw error.
    throw new Error('Calendar feed request failed');
  }
  if (!response.ok) throw new Error(`Calendar feed returned HTTP ${response.status}`);
  return response.text();
}

/** Any failure throws before the write, leaving the existing blocked dates alone. */
export async function syncBlockedDates({ client, icsUrl, fetchImpl = fetch, now = new Date() }) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  const googleEntries = parseBlockedDates(await fetchFeed(icsUrl, fetchImpl), today);

  const page = await client.getDocument(DOCUMENT_ID);
  if (!page) throw new Error('Contact page document not found in Sanity');

  const current = page.blockedDates || [];
  const next = mergeBlockedDates(current, googleEntries);
  if (isDeepStrictEqual(current, next)) return { changed: false, googleEntries: googleEntries.length };

  // ifRevisionId rejects the write if someone published an edit since the read.
  await client.patch(DOCUMENT_ID).ifRevisionId(page._rev).set({ blockedDates: next }).commit();
  return { changed: true, googleEntries: googleEntries.length };
}

/** Scheduled in netlify.toml. Runs only on the published production deploy. */
export default async () => {
  const { BLOCKED_DATES_ICS_URL: icsUrl, SANITY_AUTH_TOKEN: token } = process.env;
  if (!icsUrl || !token) {
    console.error('Blocked dates sync: BLOCKED_DATES_ICS_URL and SANITY_AUTH_TOKEN are required');
    return new Response(null, { status: 500 });
  }

  try {
    const client = createClient({
      projectId: process.env.VITE_SANITY_PROJECT_ID || '6q20c2o5',
      dataset: process.env.VITE_SANITY_DATASET || 'production',
      apiVersion: '2024-01-01',
      useCdn: false,
      token,
    });
    const result = await syncBlockedDates({ client, icsUrl });
    console.log('Blocked dates sync complete', result);
    return new Response(null, { status: 204 });
  } catch (error) {
    // Client errors can carry request details; log only status or our own message.
    console.error('Blocked dates sync failed', error?.statusCode
      ? { sanityStatus: error.statusCode }
      : { message: error?.message });
    return new Response(null, { status: 500 });
  }
};
