import React from "react";

export function DataTable({
  columns,
  rows,
}: {
  columns: string[];
  rows: (string | React.ReactNode)[][];
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--fg-line)] bg-white">
      <div className="overflow-x-auto">
        <table className="min-w-full">
          <thead className="border-b border-[var(--fg-line)] bg-[#F6F7F9]">
            <tr>
              {columns.map((column) => (
                <th
                  key={column}
                  className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500"
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr
                key={rowIndex}
                className="border-b border-[var(--fg-line)] last:border-b-0"
              >
                {row.map((cell, cellIndex) => (
                  <td
                    key={cellIndex}
                    className="px-4 py-3 text-[13px] text-slate-700"
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
