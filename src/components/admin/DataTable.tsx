import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { EmptyState, Skeleton } from "./ui";

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Value used for sorting and text filtering. */
  value?: (row: T) => string | number;
  sortable?: boolean;
  align?: "left" | "right";
}

export interface DataTableProps<T> {
  rows: T[] | undefined;
  columns: Column<T>[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  searchable?: boolean;
  searchPlaceholder?: string;
  filters?: ReactNode;
  pageSize?: number;
  emptyTitle?: string;
  onRowClick?: (row: T) => void;
}

export function DataTable<T>({ rows, columns, rowKey, loading, error, searchable, searchPlaceholder = "Search…", filters, pageSize = 25, emptyTitle = "Nothing here yet", onRowClick }: DataTableProps<T>) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(1);

  const processed = useMemo(() => {
    let r = rows ?? [];
    if (q) {
      const s = q.toLowerCase();
      r = r.filter((row) => columns.some((c) => String(c.value?.(row) ?? "").toLowerCase().includes(s)));
    }
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      if (col?.value) r = [...r].sort((a, b) => (col.value!(a) > col.value!(b) ? sort.dir : col.value!(a) < col.value!(b) ? -sort.dir : 0));
    }
    return r;
  }, [rows, q, sort, columns]);

  const pages = Math.max(1, Math.ceil(processed.length / pageSize));
  const cur = Math.min(page, pages);
  const visible = processed.slice((cur - 1) * pageSize, cur * pageSize);

  return (
    <div className="card" style={{ padding: 0 }}>
      {(searchable || filters) && (
        <div className="row" style={{ padding: "16px 18px", borderBottom: "1px solid var(--line)" }}>
          {searchable && (
            <label className="search" style={{ maxWidth: 360 }}>
              <Search className="i" />
              <input type="search" value={q} placeholder={searchPlaceholder} aria-label="Search table" onChange={(e) => { setQ(e.target.value); setPage(1); }} />
            </label>
          )}
          {filters}
        </div>
      )}
      <div style={{ overflowX: "auto", padding: "0 10px" }}>
        <table className="tbl">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={c.align === "right" ? "num" : undefined}>
                  {c.sortable ? (
                    <button type="button" className="inline-flex items-center gap-1" onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 1 ? -1 : 1 } : { key: c.key, dir: 1 }))}>
                      {c.header}
                      {sort?.key === c.key && (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading &&
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i}>
                  {columns.map((c) => (
                    <td key={c.key}><Skeleton className="h-4 w-full" /></td>
                  ))}
                </tr>
              ))}
            {!loading &&
              visible.map((row) => (
                <tr key={rowKey(row)} onClick={onRowClick ? () => onRowClick(row) : undefined} style={onRowClick ? { cursor: "pointer" } : undefined}>
                  {columns.map((c) => (
                    <td key={c.key} className={c.align === "right" ? "num" : undefined}>{c.cell(row)}</td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
        {!loading && error && <EmptyState title="Could not load data" body={error} />}
        {!loading && !error && processed.length === 0 && <EmptyState title={emptyTitle} />}
      </div>
      {processed.length > pageSize && (
        <div className="row" style={{ justifyContent: "space-between", padding: "12px 18px", borderTop: "1px solid var(--line)" }}>
          <span className="muted" style={{ fontSize: 13 }}>
            {(cur - 1) * pageSize + 1}–{Math.min(cur * pageSize, processed.length)} of {processed.length}
          </span>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="ibtn" aria-label="Previous page" disabled={cur === 1} onClick={() => setPage(cur - 1)}><ChevronLeft className="i" /></button>
            <button type="button" className="ibtn" aria-label="Next page" disabled={cur === pages} onClick={() => setPage(cur + 1)}><ChevronRight className="i" /></button>
          </div>
        </div>
      )}
    </div>
  );
}
