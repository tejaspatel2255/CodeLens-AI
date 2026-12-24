import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { runPurge } from '../scripts/purge-guest-data.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function createMockSupabase(initialData) {
  const store = {
    codelens_users: [...(initialData.codelens_users || [])],
    code_analyses: [...(initialData.code_analyses || [])],
    codelens_otps: [...(initialData.codelens_otps || [])],
  };

  return {
    store,
    from(table) {
      let op = 'select';
      let filters = [];
      let rangeArgs = null;
      let limitVal = null;
      let orderCol = null;
      let orderAsc = true;

      const builder = {
        select() {
          return builder;
        },
        delete() {
          op = 'delete';
          return builder;
        },
        range(from, to) {
          rangeArgs = [from, to];
          return builder;
        },
        lt(col, val) {
          filters.push((r) => r[col] < val);
          return builder;
        },
        gt(col, val) {
          filters.push((r) => r[col] > val);
          return builder;
        },
        in(col, vals) {
          const set = new Set(vals);
          filters.push((r) => set.has(r[col]));
          return builder;
        },
        order(col, opts = {}) {
          orderCol = col;
          orderAsc = opts.ascending !== false;
          return builder;
        },
        limit(n) {
          limitVal = n;
          return builder;
        },
        then(resolve, reject) {
          try {
            const rows = store[table] || [];
            if (op === 'delete') {
              const removed = rows.filter((r) => filters.every((fn) => fn(r)));
              store[table] = rows.filter((r) => !filters.every((fn) => fn(r)));
              return Promise.resolve({ data: removed, error: null }).then(resolve, reject);
            }

            let matched = rows.filter((r) => filters.every((fn) => fn(r)));
            if (orderCol) {
              matched = [...matched].sort((a, b) => {
                const av = a[orderCol] ?? '';
                const bv = b[orderCol] ?? '';
                return orderAsc ? (av > bv ? 1 : -1) : av < bv ? 1 : -1;
              });
            }
            if (rangeArgs) {
              matched = matched.slice(rangeArgs[0], rangeArgs[1] + 1);
            }
            if (limitVal !== null) {
              matched = matched.slice(0, limitVal);
            }
            return Promise.resolve({ data: matched, error: null }).then(resolve, reject);
          } catch (err) {
            return Promise.reject(err).then(resolve, reject);
          }
        },
      };

      return builder;
    },
  };
}

describe('Phase 9 Data Retention', () => {
  it('004_retention_jobs.sql defines both secure functions, REVOKEs, and cron schedules', () => {
    const sqlPath = path.resolve(__dirname, '../db/migrations/004_retention_jobs.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');

    expect(sql).toContain('public.purge_guest_analyses');
    expect(sql).toContain('public.purge_expired_otps');
    expect(sql).toContain('SECURITY DEFINER');
    expect(sql).toContain('SET search_path = public, pg_temp');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.purge_guest_analyses(interval) FROM PUBLIC, anon, authenticated');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.purge_expired_otps() FROM PUBLIC, anon, authenticated');
    expect(sql).toContain("cron.schedule(\n  'purge-guest-analyses'");
    expect(sql).toContain("cron.schedule(\n  'purge-expired-otps'");
  });

  it('purge-guest-data --dry-run counts candidate guest/OTP rows without deleting or touching registered users', async () => {
    const now = Date.parse('2026-12-24T12:00:00Z');
    const oldIso = '2026-10-01T00:00:00Z';
    const freshIso = '2026-12-23T00:00:00Z';
    const registeredId = '11111111-1111-4111-8111-111111111111';
    const guestId = '22222222-2222-4222-8222-222222222222';

    const mockSb = createMockSupabase({
      codelens_users: [{ id: registeredId }],
      code_analyses: [
        { id: 'a1', user_session: guestId, is_public: false, created_at: oldIso },
        { id: 'a2', user_session: guestId, is_public: true, created_at: oldIso },
        { id: 'a3', user_session: registeredId, is_public: false, created_at: oldIso },
        { id: 'a4', user_session: guestId, is_public: false, created_at: freshIso },
      ],
      codelens_otps: [
        { id: 'o1', expires_at: oldIso, created_at: oldIso },
        { id: 'o2', expires_at: '2026-12-24T11:30:00Z', created_at: '2026-12-24T11:30:00Z' },
      ],
    });

    const logs = [];
    const summary = await runPurge({
      supabaseClient: mockSb,
      dryRun: true,
      nowMs: now,
      log: (m) => logs.push(m),
    });

    expect(summary.dryRun).toBe(true);
    expect(summary.guestAnalysesCount).toBe(2);
    expect(summary.expiredOtpsCount).toBe(1);
    expect(mockSb.store.code_analyses).toHaveLength(4);
    expect(mockSb.store.codelens_otps).toHaveLength(2);
    expect(logs[0]).toContain('[DRY RUN]');
  });

  it('purge-guest-data deletes old guest rows (including public) and expired OTPs while preserving registered user rows', async () => {
    const now = Date.parse('2026-12-24T12:00:00Z');
    const oldIso = '2026-10-01T00:00:00Z';
    const freshIso = '2026-12-23T00:00:00Z';
    const registeredId = '11111111-1111-4111-8111-111111111111';
    const guestId = '22222222-2222-4222-8222-222222222222';

    const mockSb = createMockSupabase({
      codelens_users: [{ id: registeredId }],
      code_analyses: [
        { id: 'a1', user_session: guestId, is_public: false, created_at: oldIso },
        { id: 'a2', user_session: guestId, is_public: true, created_at: oldIso },
        { id: 'a3', user_session: registeredId, is_public: false, created_at: oldIso },
        { id: 'a4', user_session: guestId, is_public: false, created_at: freshIso },
      ],
      codelens_otps: [
        { id: 'o1', expires_at: oldIso, created_at: oldIso },
        { id: 'o2', expires_at: '2026-12-24T11:30:00Z', created_at: '2026-12-24T11:30:00Z' },
      ],
    });

    const summary = await runPurge({
      supabaseClient: mockSb,
      dryRun: false,
      nowMs: now,
      log: () => {},
    });

    expect(summary.guestAnalysesCount).toBe(2);
    expect(summary.expiredOtpsCount).toBe(1);
    expect(mockSb.store.code_analyses.map((r) => r.id)).toEqual(['a3', 'a4']);
    expect(mockSb.store.codelens_otps.map((r) => r.id)).toEqual(['o2']);
  });
});
