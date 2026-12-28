/*
Adapted from FlashBoard ResultView.
MIT License

Copyright (c) 2026 Flashboard contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
"use client";

import React, { useId, useState, type ReactNode } from "react";

type Cell = string | number | null;

// Both views belong to one result. The parent owns loading and authorization.
export function ResultView<Row>({
  label,
  columns,
  rows,
  cells,
  children,
}: {
  label: string;
  columns: readonly string[];
  rows: readonly Row[];
  cells: (row: Row) => readonly Cell[];
  children: ReactNode;
}) {
  const id = useId();
  const [table, setTable] = useState(false);
  const action = table ? "View as chart" : "View as table";
  return (
    <section className="min-w-0 rounded-xl border border-void-300 bg-void-50 p-4 sm:p-5">
      <div className="mb-5 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{label}</h2>
        <button
          type="button"
          className="shrink-0 rounded-md border border-void-400 px-2 py-2 text-xs text-text-secondary hover:text-white focus-visible:outline-neon-green"
          aria-controls={id}
          aria-label={action + " — " + label}
          onClick={() => setTable((v) => !v)}
        >
          {action}
        </button>
      </div>
      <div id={id}>
        {table ? (
          <div
            tabIndex={0}
            role="region"
            aria-label={label + " data"}
            style={{ overflow: "auto", maxHeight: "24rem" }}
          >
            <table
              aria-label={label}
              className="w-full text-left text-sm tabular-nums [&_th]:font-medium [&_th]:text-text-secondary [&_td]:whitespace-nowrap [&_tr]:border-b [&_tr]:border-void-300 [&_td]:py-2 [&_th]:py-2 [&_th]:pr-4 [&_td]:pr-4"
            >
              <thead>
                <tr>
                  {columns.map((column, i) => (
                    <th key={i} scope="col">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i}>
                    {cells(row).map((value, j) =>
                      j === 0 ? (
                        <th scope="row" key={j}>
                          {value}
                        </th>
                      ) : (
                        <td key={j}>{value}</td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}
