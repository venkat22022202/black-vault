import { Client } from "pg";
import { PgDialect } from "drizzle-orm/pg-core";
import { expect, it } from "vitest";
import { usageQuery, usageRange, type UsageReport } from "../usage-analytics";

const range = {
  from: "2026-01-31",
  to: "2026-02-02",
  interval: "day",
} as const;

it("only accepts bounded calendar dates and no caller-selected user", () => {
  for (const patch of [
    { from: "2026-02-30" },
    { to: "2026-01-30" },
    { to: "2027-02-01" },
    { interval: "hour" },
    { userId: "other" },
  ])
    expect(usageRange.safeParse({ ...range, ...patch }).success).toBe(false);
  expect(usageRange.parse({ ...range, to: range.from }).to).toBe(range.from);
});

// Optional PostgreSQL test. Both names shadow application tables on this
// connection only. No seed data, migrations or application credentials needed.
it.skipIf(!process.env.ANALYTICS_TEST_URL)(
  "isolates usage and preserves UTC boundaries, gaps and fractional cents",
  async () => {
    const db = new Client({ connectionString: process.env.ANALYTICS_TEST_URL });
    const owner = "00000000-0000-4000-8000-000000000001";
    const dialect = new PgDialect();
    const read = async (interval: "day" | "week" | "month", userId = owner) => {
      const { sql, params } = dialect.sqlToQuery(
        usageQuery(userId, { ...range, interval }),
      );
      return (await db.query<UsageReport>(sql, params)).rows[0];
    };
    await db.connect();
    try {
      await db.query(`
      set time zone 'America/Los_Angeles';
      create temporary table proxy_sessions (user_id uuid, id int, label text);
      create temporary table proxy_logs (
        user_id uuid, session_id int, created_at timestamptz, provider text,
        model text, total_tokens int, estimated_cost numeric(14,8), latency_ms int
      );
      insert into pg_temp.proxy_sessions values
        ('${owner}', 1, 'Studio'), ('${owner}', 2, 'Paper'),
        (gen_random_uuid(), 3, 'Private');
      insert into pg_temp.proxy_logs values
        ('${owner}', 1, '2026-01-30 23:59:59.999999Z','x','early',1,90,500),
        ('${owner}', 1, '2026-01-31 00:00Z','a','small',4,0.00000001,99),
        ('${owner}', 1, '2026-01-31 18:00Z','b',null,5,0.00000002,100),
        ('${owner}', 2, '2026-02-02 23:59:59.999999Z','a','large',6,1,5000),
        ('${owner}', 2, '2026-02-03 00:00Z','b','late',2,99,1000);
      insert into pg_temp.proxy_logs
        select user_id, id, '2026-02-01 04:00Z', 'secret','secret',1000,100,50
        from pg_temp.proxy_sessions where id=3;
    `);
      const day = await read("day");
      expect(day).toMatchObject({
        requests: 3,
        tokens: 15,
        cost: "1.00000003",
      });
      expect(day.series.map((r) => [r.day, r.tokens, r.providers])).toEqual([
        ["2026-01-31", 9, { a: 1, b: 1 }],
        ["2026-02-01", 0, {}],
        ["2026-02-02", 6, { a: 1 }],
      ]);
      expect(day.latency.map((b) => b.requests)).toEqual([1, 1, 1]);
      expect(day.models.map((r) => r.name)).toEqual([
        "large",
        "Unknown",
        "small",
      ]);
      expect(day.sessions.map((r) => r.name)).toEqual(["Paper", "Studio"]);
      expect(day.sessionsByTokens.map((r) => r.name)).toEqual([
        "Studio",
        "Paper",
      ]);
      expect((await read("week")).series.map((r) => r.day)).toEqual([
        "2026-01-26",
        "2026-02-02",
      ]);
      expect((await read("month")).series.map((r) => r.day)).toEqual([
        "2026-01-01",
        "2026-02-01",
      ]);
      expect(
        await read("week", "00000000-0000-4000-8000-000000000009"),
      ).toMatchObject({
        requests: 0,
        latency: [],
        models: [],
        sessions: [],
        sessionsByTokens: [],
      });
    } finally {
      await db.end();
    }
  },
);
