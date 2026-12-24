import crypto from 'node:crypto';

export const dbStore = {
  codelens_users: [],
  codelens_otps: [],
  code_analyses: [],
};

export function resetDbStore() {
  dbStore.codelens_users = [];
  dbStore.codelens_otps = [];
  dbStore.code_analyses = [];
}

export function createQueryBuilder(table) {
  let op = 'select';
  let payload = null;
  const filters = [];
  let limitCount = null;
  let rangeArgs = null;
  let orderField = null;
  let orderAsc = true;

  const matches = (row) =>
    filters.every((f) => {
      if (f.type === 'eq') return row[f.col] === f.val;
      if (f.type === 'neq') return row[f.col] !== f.val;
      if (f.type === 'lt') return row[f.col] < f.val;
      if (f.type === 'gt') return row[f.col] > f.val;
      if (f.type === 'in') return f.set.has(row[f.col]);
      return true;
    });

  const exec = () => {
    const rows = dbStore[table] || [];

    if (op === 'insert') {
      const toInsert = (Array.isArray(payload) ? payload : [payload]).map((item) => ({
        id: item.id || crypto.randomUUID(),
        created_at: item.created_at || new Date().toISOString(),
        ...item,
      }));
      dbStore[table].push(...toInsert);
      return { data: toInsert, error: null };
    }

    if (op === 'update') {
      const updated = [];
      dbStore[table] = rows.map((r) => {
        if (matches(r)) {
          const next = { ...r, ...payload };
          updated.push(next);
          return next;
        }
        return r;
      });
      return { data: updated, error: null };
    }

    if (op === 'delete') {
      const removed = rows.filter(matches);
      dbStore[table] = rows.filter((r) => !matches(r));
      return { data: removed, error: null };
    }

    let selected = rows.filter(matches);
    if (orderField) {
      selected = [...selected].sort((a, b) => {
        const av = a[orderField] ?? '';
        const bv = b[orderField] ?? '';
        if (av === bv) return 0;
        return orderAsc ? (av > bv ? 1 : -1) : av < bv ? 1 : -1;
      });
    }
    if (rangeArgs) {
      selected = selected.slice(rangeArgs[0], rangeArgs[1] + 1);
    }
    if (limitCount !== null) {
      selected = selected.slice(0, limitCount);
    }
    return { data: selected, error: null };
  };

  const builder = {
    select() {
      return builder;
    },
    insert(rows) {
      op = 'insert';
      payload = rows;
      return builder;
    },
    update(vals) {
      op = 'update';
      payload = vals;
      return builder;
    },
    delete() {
      op = 'delete';
      return builder;
    },
    eq(col, val) {
      filters.push({ type: 'eq', col, val });
      return builder;
    },
    neq(col, val) {
      filters.push({ type: 'neq', col, val });
      return builder;
    },
    lt(col, val) {
      filters.push({ type: 'lt', col, val });
      return builder;
    },
    gt(col, val) {
      filters.push({ type: 'gt', col, val });
      return builder;
    },
    in(col, vals) {
      filters.push({ type: 'in', col, set: new Set(vals) });
      return builder;
    },
    order(col, opts = {}) {
      orderField = col;
      orderAsc = opts.ascending !== false;
      return builder;
    },
    range(from, to) {
      rangeArgs = [from, to];
      return builder;
    },
    limit(n) {
      limitCount = n;
      return builder;
    },
    async maybeSingle() {
      const res = exec();
      return { data: res.data?.[0] || null, error: res.error };
    },
    async single() {
      const res = exec();
      if (!res.data?.[0]) return { data: null, error: { message: 'Row not found' } };
      return { data: res.data[0], error: null };
    },
    then(resolve, reject) {
      return Promise.resolve(exec()).then(resolve, reject);
    },
  };

  return builder;
}

export function createMockSupabaseClient() {
  return {
    from: (table) => createQueryBuilder(table),
  };
}
