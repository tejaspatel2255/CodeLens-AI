import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env'), override: true });

if (!process.env.SUPABASE_URL?.trim() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
  process.exit(1);
}

const { supabase } = await import('../lib/supabase.js');

const RETENTION_DAYS = 30;
const cutoffIso = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();

async function fetchRegisteredUserIds() {
  const ids = new Set();
  let from = 0;
  const pageSize = 1000;

  while (true) {
    const { data, error } = await supabase
      .from('codelens_users')
      .select('id')
      .range(from, from + pageSize - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;

    for (const row of data) {
      ids.add(row.id);
    }
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return ids;
}

async function purgeOldGuestAnalyses() {
  const registeredIds = await fetchRegisteredUserIds();
  let totalDeleted = 0;
  let lastCreatedAt = null;

  while (true) {
    let query = supabase
      .from('code_analyses')
      .select('id, user_session, created_at')
      .lt('created_at', cutoffIso)
      .order('created_at', { ascending: true })
      .limit(500);

    if (lastCreatedAt) {
      query = query.gt('created_at', lastCreatedAt);
    }

    const { data, error } = await query;
    if (error) throw error;
    if (!data || data.length === 0) break;

    lastCreatedAt = data[data.length - 1].created_at;
    const guestRowIds = data
      .filter((row) => !registeredIds.has(row.user_session))
      .map((row) => row.id);

    if (guestRowIds.length > 0) {
      const { error: delErr } = await supabase
        .from('code_analyses')
        .delete()
        .in('id', guestRowIds);
      if (delErr) throw delErr;
      totalDeleted += guestRowIds.length;
    }

    if (data.length < 500) break;
  }

  console.log(`Purged ${totalDeleted} guest code_analyses rows older than ${RETENTION_DAYS} days (cutoff=${cutoffIso}).`);
}

purgeOldGuestAnalyses().catch((err) => {
  console.error('Purge guest data failed:', err?.message || err);
  process.exit(1);
});
