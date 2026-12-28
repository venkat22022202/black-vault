import { sql } from "drizzle-orm";
import { z } from "zod";

export const usageRange = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    interval: z.enum(["day", "week", "month"]),
  })
  .strict()
  .refine(({ from, to }) => {
    const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
    return from >= "0001-01-01" && days >= 0 && days < 366;
  }, "Select 1–366 days in chronological order.");

export type UsageRange = z.infer<typeof usageRange>;
type Totals = { requests: number; tokens: number; cost: string };
export type UsageReport = Totals & {
  series: (Totals & { day: string; providers: Record<string, number> })[];
  latency: { bucket: string; requests: number }[];
  models: (Totals & { name: string })[];
  sessions: (Totals & { name: string })[];
  sessionsByTokens: (Totals & { name: string })[];
};

// One statement gives the charts and rankings the same snapshot. Keep monetary
// sums in Postgres numeric and return decimal strings, including inside JSON.
export function usageQuery(userId: string, { from, to, interval }: UsageRange) {
  return sql`
    with bounds as (
      select ${from}::date as first_day, ${to}::date as last_day,
             ${interval}::text as grain
    ), scoped as (
      select date_trunc(grain, created_at at time zone 'UTC')::date as day,
             provider, model, session_id, total_tokens, estimated_cost, latency_ms
      from proxy_logs cross join bounds
      where user_id = ${userId}::uuid
        and created_at >= (first_day::timestamp at time zone 'UTC')
        and created_at < ((last_day + 1)::timestamp at time zone 'UTC')
    ), periods as (
      select generate_series(date_trunc(grain, first_day::timestamp),
                             date_trunc(grain, last_day::timestamp),
                             ('1 ' || grain)::interval)::date as day
      from bounds
    ), traffic as (
      select day, provider, count(*) as requests, sum(total_tokens) as tokens,
             sum(estimated_cost) as cost
      from scoped group by day, provider
    ), series as (
      select day, coalesce(sum(requests), 0) as requests, coalesce(sum(tokens), 0) as tokens,
             coalesce(sum(cost), 0)::text as cost,
             coalesce(json_object_agg(provider, requests)
               filter (where provider is not null), '{}'::json) as providers
      from periods left join traffic using (day) group by day
    ), latency as (
      select bucket, count(*) as requests from (
        select case when latency_ms < 100 then '<100 ms'
                    when latency_ms < 500 then '100–499 ms'
                    when latency_ms < 1000 then '500–999 ms'
                    when latency_ms < 5000 then '1–<5 s'
                    else '≥5 s' end as bucket, latency_ms from scoped
      ) b group by bucket order by min(latency_ms)
    ), models as (
      select coalesce(model, 'Unknown') as name, count(*) as requests,
             sum(total_tokens) as tokens, sum(estimated_cost)::text as cost
      from scoped group by model order by sum(estimated_cost) desc, model limit 10
    ), session_totals as (
      select s.id, s.label as name, count(*) as requests, sum(l.total_tokens) as tokens,
             sum(l.estimated_cost) as amount
      from scoped l join proxy_sessions s on s.id = l.session_id and s.user_id = ${userId}::uuid
      group by s.id, s.label
    ), sessions as (
      select name, requests, tokens, amount::text as cost
      from session_totals order by amount desc, id limit 10
    ), busy as (
      select name, requests, tokens, amount::text as cost
      from session_totals order by tokens desc, id limit 10
    )
    select count(*)::int as requests, coalesce(sum(total_tokens), 0)::float8 as tokens,
           coalesce(sum(estimated_cost), 0)::text as cost,
           (select json_agg(series order by day) from series) as series,
           coalesce((select json_agg(latency) from latency), '[]') as latency,
           coalesce((select json_agg(models) from models), '[]') as models,
           coalesce((select json_agg(sessions) from sessions), '[]') as sessions,
           coalesce((select json_agg(busy) from busy), '[]') as "sessionsByTokens"
    from scoped
  `;
}
