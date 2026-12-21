// Run production D1 statements and transactional batches against in-memory SQLite.
export function testD1(sqlite) {
  function prepare(sql, args = []) {
    return {
      bind: (...values) => prepare(sql, values),
      async run() {
        const { changes } = sqlite.prepare(sql).run(...args);
        return { success: true, meta: { changes } };
      },
      async first() {
        return sqlite.prepare(sql).get(...args) ?? null;
      },
      async all() {
        return { success: true, results: sqlite.prepare(sql).all(...args), meta: {} };
      },
    };
  }

  return {
    prepare,
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const result = [];
        for (const statement of statements) result.push(await statement.run());
        sqlite.exec('COMMIT');
        return result;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
