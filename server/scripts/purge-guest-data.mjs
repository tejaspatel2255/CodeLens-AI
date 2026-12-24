import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_RETENTION_DAYS = 30;
const OTP_RETENTION_DAYS = 1;

async function fetchRegisteredUserIds(supabaseClient) {
  const ids = new Set();
  let from = 0;
  const pageSize = 1000;

  while (true) {
    const { data, error } = await supabaseClient
      .from('codelens_users')
      .select('id')
      .range(from, from + pageSize - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;

    for (const row of data) {
      ids.add(String(row.id));
    }
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return ids;
}

/**
 * Manual fallback for Supabase pg_cron retention (004_retention_jobs.sql).
 * Matches the SQL functions:
 * - Deletes guest code_analyses older than 30 days (including is_public = true guest rows)
 * - Deletes expired codelens_otps whose expires_at is older than 1 day
 * Pass dryRun: true (--dry-run) to report candidate counts without deleting anything.
 */
export async function runPurge({
  supabaseClient,
  dryRun = false,
  retentionDays = DEFAULT_RETENTION_DAYS,
  nowMs = Date.now(),
  log = console.log,
} = {}) {
  const guestCutoffIso = new Date(nowMs - retentionDays * 24 * 60 * 60 * 1000).toISOString();
  const otpCutoffIso = new Date(nowMs - OTP_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const registeredIds = await fetchRegisteredUserIds(supabaseClient);

  let guestAnalysesCount = 0;
  let lastCreatedAt = null;

  while (true) {
    let query = supabaseClient
      .from('code_analyses')
      .select('id, user_session, created_at')
      .lt('created_at', guestCutoffIso)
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
      .filter((row) => !registeredIds.has(String(row.user_session)))
      .map((row) => row.id);

    if (guestRowIds.length > 0) {
      if (!dryRun) {
        const { error: delErr } = await supabaseClient
          .from('code_analyses')
          .delete()
          .in('id', guestRowIds);
        if (delErr) throw delErr;
      }
      guestAnalysesCount += guestRowIds.length;
    }

    if (data.length < 500) break;
  }

  let expiredOtpsCount = 0;
  let lastOtpCreatedAt = null;

  while (true) {
    let otpQuery = supabaseClient
      .from('codelens_otps')
      .select('id, expires_at, created_at')
      .lt('expires_at', otpCutoffIso)
      .order('created_at', { ascending: true })
      .limit(500);

    if (lastOtpCreatedAt) {
      otpQuery = otpQuery.gt('created_at', lastOtpCreatedAt);
    }

    const { data: otpRows, error: otpErr } = await otpQuery;
    if (otpErr) throw otpErr;
    if (!otpRows || otpRows.length === 0) break;

    lastOtpCreatedAt = otpRows[otpRows.length - 1].created_at;
    const otpIds = otpRows.map((r) => r.id);

    if (otpIds.length > 0) {
      if (!dryRun) {
        const { error: delOtpErr } = await supabaseClient
          .from('codelens_otps')
          .delete()
          .in('id', otpIds);
        if (delOtpErr) throw delOtpErr;
      }
      expiredOtpsCount += otpIds.length;
    }

    if (otpRows.length < 500) break;
  }

  const modeLabel = dryRun ? '[DRY RUN] Would purge' : 'Purged';
  log(
    `${modeLabel} ${guestAnalysesCount} guest code_analyses rows older than ${retentionDays} days (cutoff=${guestCutoffIso}) and ${expiredOtpsCount} expired codelens_otps rows (cutoff=${otpCutoffIso}).`
  );

  return { dryRun, guestAnalysesCount, expiredOtpsCount, guestCutoffIso, otpCutoffIso };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  dotenv.config({ path: path.resolve(__dirname, '../../.env'), override: false });

  if (!process.env.SUPABASE_URL?.trim() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
    process.exit(1);
  }

  const { supabase } = await import('../lib/supabase.js');
  const dryRun = process.argv.includes('--dry-run');

  runPurge({ supabaseClient: supabase, dryRun }).catch((err) => {
    console.error('Purge guest data failed:', err?.message || err);
    process.exit(1);
  });
}
