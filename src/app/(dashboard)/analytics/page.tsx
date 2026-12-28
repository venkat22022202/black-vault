"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { trpc } from "@/lib/trpc";
import type {
  UsageRange,
  UsageReport,
} from "@/server/services/usage-analytics";
import { ResultView } from "./result-view";

const colors = [
  "#00ff88",
  "#38bdf8",
  "#a78bfa",
  "#fbbf24",
  "#fb7185",
  "#2dd4bf",
];
const axis = { fontSize: 11, fill: "#a1a1aa" };
const tooltip = {
  background: "#111",
  border: "1px solid #333",
  borderRadius: 8,
};
const compact = new Intl.NumberFormat("en-US", { notation: "compact" });
const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 8,
});
const field =
  "min-w-0 rounded-lg border border-void-400 bg-void-100 px-3 py-2 text-sm text-text-primary [color-scheme:dark] focus-visible:outline-neon-green";

function recent(days: number) {
  const end = new Date();
  const to = end.toISOString().slice(0, 10);
  end.setUTCDate(end.getUTCDate() - days + 1);
  return { from: end.toISOString().slice(0, 10), to };
}

export default function AnalyticsPage() {
  const [dates, setDates] = useState(() => recent(30));
  const [interval, setIntervalUnit] = useState<UsageRange["interval"]>("day");
  const [days, setDays] = useState("30");
  const duration = Date.parse(dates.to) - Date.parse(dates.from);
  const valid = duration >= 0 && duration < 366 * 86400000;
  const report = trpc.cost.usage.useQuery(
    { ...dates, interval },
    { enabled: valid, retry: false },
  );
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Usage analytics</h1>
        <p className="mt-1 text-sm text-text-secondary">
          Your proxy requests and estimated costs in USD. Dates include both
          endpoints in UTC.
        </p>
      </header>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs text-text-secondary">
          Date range
          <select
            className={field}
            value={days}
            onChange={(e) => {
              setDays(e.target.value);
              if (e.target.value !== "custom")
                setDates(recent(Number(e.target.value)));
            }}
          >
            {[7, 30, 90].map((n) => (
              <option key={n} value={n}>
                Last {n} days
              </option>
            ))}
            <option value="custom">Custom</option>
          </select>
        </label>
        {days === "custom" &&
          (["from", "to"] as const).map((key) => (
            <label key={key} className="grid gap-1 text-xs text-text-secondary">
              {key === "from" ? "From" : "Through"}
              <input
                className={field}
                type="date"
                value={dates[key]}
                onChange={(e) => setDates({ ...dates, [key]: e.target.value })}
              />
            </label>
          ))}
        <label className="grid gap-1 text-xs text-text-secondary">
          Group by
          <select
            className={field}
            value={interval}
            onChange={(e) =>
              setIntervalUnit(e.target.value as UsageRange["interval"])
            }
          >
            <option value="day">Day</option>
            <option value="week">Week (Mon)</option>
            <option value="month">Month</option>
          </select>
        </label>
      </div>
      {!valid ? (
        <p role="alert">Select 1–366 days in chronological order.</p>
      ) : report.isError ? (
        <p role="alert">
          Usage could not be loaded.{" "}
          <button className="underline" onClick={() => report.refetch()}>
            Retry
          </button>
        </p>
      ) : !report.data ? (
        <p role="status">Loading usage…</p>
      ) : !report.data.requests ? (
        <p role="status">No proxy requests in this range.</p>
      ) : (
        <Analytics report={report.data} />
      )}
    </div>
  );
}

function Analytics({ report }: { report: UsageReport }) {
  const [rank, setRank] = useState("cost");
  const providers = Array.from(
    new Set(report.series.flatMap((row) => Object.keys(row.providers))),
  ).sort();
  const timeline = report.series.map((row) => ({
    ...row,
    spend: Number(row.cost),
    counts: providers.map((name) => row.providers[name] ?? 0),
  }));
  const axes = (
    <>
      <CartesianGrid vertical={false} stroke="#262626" />
      <XAxis
        dataKey="day"
        tick={axis}
        tickLine={false}
        minTickGap={28}
        tickFormatter={(s: string) => s.slice(5)}
      />
    </>
  );
  return (
    <>
      <dl className="grid gap-3 sm:grid-cols-3">
        {[
          ["Estimated cost", dollars.format(Number(report.cost))],
          ["Requests", report.requests.toLocaleString("en-US")],
          ["Tokens", report.tokens.toLocaleString("en-US")],
        ].map(([label, value]) => (
          <div
            key={label}
            className="rounded-xl border border-void-300 bg-void-50 p-5"
          >
            <dt className="text-sm text-text-secondary">{label}</dt>
            <dd className="mt-2 break-all text-2xl font-semibold tabular-nums">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ResultView
          label="Estimated cost"
          columns={["Period starting (UTC)", "Cost (USD)"]}
          rows={timeline}
          cells={(r) => [r.day, dollars.format(r.spend)]}
        >
          <ResponsiveContainer width="100%" height={216}>
            <LineChart data={timeline}>
              {axes}
              <YAxis
                tick={axis}
                tickFormatter={(n) => "$" + compact.format(n)}
                width={66}
              />
              <Tooltip
                contentStyle={tooltip}
                formatter={(n) => dollars.format(Number(n))}
              />
              <Line
                dataKey="spend"
                name="Estimated cost"
                dot={timeline.length < 10}
                stroke={colors[0]}
                strokeWidth={2}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </ResultView>
        <ResultView
          label="Requests by provider"
          columns={["Period starting (UTC)", ...providers]}
          rows={timeline}
          cells={(r) => [r.day, ...r.counts]}
        >
          <ResponsiveContainer width="100%" height={216}>
            <BarChart data={timeline}>
              {axes}
              <YAxis
                tick={axis}
                allowDecimals={false}
                tickFormatter={(n) => compact.format(n)}
                width={44}
              />
              <Tooltip contentStyle={tooltip} cursor={{ fill: "#222" }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {providers.map((name, i) => (
                <Bar
                  key={name}
                  name={name}
                  stackId="requests"
                  dataKey={"counts[" + i + "]"}
                  fill={colors[i % colors.length]}
                  isAnimationActive={false}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </ResultView>
        <ResultView
          label="Token usage"
          columns={["Period starting (UTC)", "Total tokens"]}
          rows={timeline}
          cells={(r) => [r.day, r.tokens]}
        >
          <ResponsiveContainer width="100%" height={216}>
            <BarChart data={timeline}>
              {axes}
              <YAxis
                tick={axis}
                allowDecimals={false}
                tickFormatter={(n) => compact.format(n)}
                width={54}
              />
              <Tooltip contentStyle={tooltip} cursor={{ fill: "#222" }} />
              <Bar
                name="Tokens"
                dataKey="tokens"
                fill={colors[1]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </ResultView>
        <ResultView
          label="Request latency"
          columns={["Latency", "Requests"]}
          rows={report.latency}
          cells={(r) => [r.bucket, r.requests]}
        >
          <ResponsiveContainer width="100%" height={216}>
            <BarChart layout="vertical" data={report.latency}>
              <XAxis
                type="number"
                allowDecimals={false}
                tick={axis}
                tickFormatter={(n) => compact.format(n)}
              />
              <YAxis
                type="category"
                dataKey="bucket"
                tick={axis}
                width={104}
                interval={0}
              />
              <Tooltip contentStyle={tooltip} cursor={{ fill: "#222" }} />
              <Bar
                name="Requests"
                dataKey="requests"
                fill={colors[2]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </ResultView>
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {(["models", "sessions"] as const).map((kind) => (
          <div
            key={kind}
            className="overflow-x-auto rounded-xl border border-void-300 bg-void-50 p-3 sm:p-5"
          >
            <table className="w-full text-left text-xs tabular-nums sm:text-sm">
              <caption className="pb-4 text-left text-sm font-semibold">
                {kind === "models" ? (
                  "Top 10 models by estimated cost"
                ) : (
                  <label className="flex flex-wrap items-center gap-2">
                    Top 10 sessions by
                    <select
                      className={field}
                      aria-label="Rank sessions by"
                      value={rank}
                      onChange={(e) => setRank(e.target.value)}
                    >
                      <option value="cost">Estimated cost</option>
                      <option value="tokens">Tokens</option>
                    </select>
                  </label>
                )}
              </caption>
              <thead className="text-xs text-text-secondary">
                <tr>
                  <th scope="col">{kind === "models" ? "Model" : "Session"}</th>
                  <th scope="col" className="px-1.5 text-right sm:px-3">
                    Requests
                  </th>
                  <th scope="col" className="text-right">
                    Tokens
                  </th>
                  <th scope="col" className="pl-1.5 text-right sm:pl-3">
                    USD
                  </th>
                </tr>
              </thead>
              <tbody>
                {(kind === "sessions" && rank === "tokens"
                  ? report.sessionsByTokens
                  : report[kind]
                ).map((r, i) => (
                  <tr key={i} className="border-b border-void-300">
                    <th
                      scope="row"
                      className="max-w-48 break-words py-3 font-normal"
                    >
                      {r.name}
                    </th>
                    <td className="px-1.5 text-right sm:px-3">
                      {r.requests.toLocaleString("en-US")}
                    </td>
                    <td className="text-right">
                      {r.tokens.toLocaleString("en-US")}
                    </td>
                    <td className="pl-1.5 text-right sm:pl-3">
                      {dollars.format(Number(r.cost))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </>
  );
}
