"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RiArrowDownSLine, RiArrowUpSLine } from "@remixicon/react";
import {
  Table,
  TableBody,
  TableCell,
  TableFoot,
  TableHead,
  TableHeaderCell,
  TableRoot,
  TableRow,
} from "@/components/tremor/Table";
import { cx } from "@/lib/tremor-cx";

export type Column<T> = {
  key: string;
  label: string;
  hint?: string;
  numeric?: boolean;
  value?: (row: T) => number | string | null;
  render: (row: T) => React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
};

export function SortableTable<T>({
  rows,
  columns,
  rowKey,
  initialSort,
  caption,
  stickyFirst = false,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  initialSort: { key: string; desc: boolean };
  caption: string;
  /** Keep the first column visible while the table scrolls horizontally. */
  stickyFirst?: boolean;
}) {
  const [sort, setSort] = useState(initialSort);
  const column = columns.find((c) => c.key === sort.key);
  const sorted = column?.value
    ? [...rows].sort((a, b) => {
        const x = column.value!(a);
        const y = column.value!(b);
        if (x === y) return 0;
        if (x === null) return 1;
        if (y === null) return -1;
        return (x < y ? -1 : 1) * (sort.desc ? -1 : 1);
      })
    : rows;
  const hasFooter = columns.some((c) => c.footer !== undefined);
  const sticky = (n: number, bg: string) =>
    stickyFirst && n === 0 ? cx("sticky left-0 z-[1] shadow-[inset_-1px_0_0_#E5E5E5]", bg) : undefined;

  // Show a fade on the right edge while there are more columns to scroll to.
  const scroller = useRef<HTMLDivElement>(null);
  const [moreRight, setMoreRight] = useState(false);
  const measure = useCallback(() => {
    const el = scroller.current;
    if (el) setMoreRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);
  useEffect(() => {
    measure();
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  return (
    <div className="relative">
    <TableRoot ref={scroller} onScroll={measure}>
      <Table className="border-b-0 text-sm">
        <caption className="sr-only">{caption}</caption>
        <TableHead className="bg-ml-canvas">
          <TableRow className="border-b border-ml-border">
            {columns.map((c, n) => {
              const active = sort.key === c.key;
              return (
                <TableHeaderCell
                  key={c.key}
                  className={cx("whitespace-nowrap px-3 py-2.5 text-xs font-semibold text-ml-muted", c.numeric && "text-right", c.className, sticky(n, "bg-ml-canvas"))}
                  aria-sort={active ? (sort.desc ? "descending" : "ascending") : undefined}
                  title={c.hint}
                >
                  {c.value ? (
                    <button
                      type="button"
                      className={cx("inline-flex items-center gap-0.5 hover:text-ml-blue-text", c.numeric && "flex-row-reverse")}
                      onClick={() => setSort({ key: c.key, desc: active ? !sort.desc : !!c.numeric })}
                    >
                      {c.label}
                      {active ? (
                        sort.desc ? <RiArrowDownSLine className="size-4" aria-hidden /> : <RiArrowUpSLine className="size-4" aria-hidden />
                      ) : (
                        <span className="size-4" />
                      )}
                    </button>
                  ) : (
                    c.label
                  )}
                </TableHeaderCell>
              );
            })}
          </TableRow>
        </TableHead>
        <TableBody>
          {sorted.map((row) => (
            <TableRow key={rowKey(row)} className="border-b border-ml-border hover:bg-ml-canvas/70">
              {columns.map((c, n) => (
                <TableCell key={c.key} className={cx("whitespace-nowrap px-3 py-3 text-ml-text", c.numeric && "tabular text-right", c.className, sticky(n, "bg-white"))}>
                  {c.render(row)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
        {hasFooter && (
          <TableFoot className="border-t-0">
            <TableRow className="bg-ml-canvas">
              {columns.map((c, n) => (
                <TableHeaderCell key={c.key} className={cx("whitespace-nowrap px-3 py-2.5 font-semibold text-ml-text", c.numeric && "tabular text-right", c.className, sticky(n, "bg-ml-canvas"))}>
                  {c.footer}
                </TableHeaderCell>
              ))}
            </TableRow>
          </TableFoot>
        )}
      </Table>
    </TableRoot>
    <div
      aria-hidden
      className={cx(
        "pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white to-transparent transition-opacity",
        moreRight ? "opacity-100" : "opacity-0",
      )}
    />
    </div>
  );
}
