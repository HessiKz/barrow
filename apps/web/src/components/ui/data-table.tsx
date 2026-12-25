'use client';

import { toPersianDigits } from '@barrow/types';
import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon } from '@/components/icons/v2';
import { useEffect, useMemo, type MouseEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { SkeletonList } from '@/components/ui/skeleton';
import { useRouter } from '@/lib/motion/navigation';
import { setUrlParams, useUrlState } from '@/lib/ui/use-url-state';
import { cn } from '@/lib/utils';

export type Column<T> = {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Makes the column sortable. */
  sortValue?: (row: T) => string | number | null | undefined;
  align?: 'start' | 'end';
  /** Figures people compare down the column. */
  numeric?: boolean;
  /** Heading of the card on phones. Defaults to the first column. */
  primary?: boolean;
  /** Leave out of the phone card. */
  hideOnCard?: boolean;
  width?: number | string;
};

const collator = new Intl.Collator('fa', { numeric: true });

/**
 * Sticky header, client-side sort and pagination, row cards under 780px.
 * Sort and page live in the URL (?sort=key | -key, ?page=2).
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  rowHref,
  onRowClick,
  pageSize = 25,
  loading,
  error,
  onRetry,
  empty,
}: {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  /** Accessible table name. */
  caption: string;
  rowHref?: (row: T) => string;
  onRowClick?: (row: T) => void;
  pageSize?: number;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  empty?: ReactNode;
}) {
  const router = useRouter();
  const [sort] = useUrlState('sort');
  const [pageText] = useUrlState('page', '1');

  const sorted = useMemo(() => {
    const list = rows ?? [];
    const desc = sort.startsWith('-');
    const value = columns.find((c) => c.key === (desc ? sort.slice(1) : sort))?.sortValue;
    if (!value) return list;
    return [...list].sort((a, b) => {
      const x = value(a) ?? '';
      const y = value(b) ?? '';
      const result = typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y));
      return desc ? -result : result;
    });
  }, [rows, sort, columns]);

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const page = Math.min(pages, Math.max(1, Number.parseInt(pageText, 10) || 1));
  const visible = sorted.slice((page - 1) * pageSize, page * pageSize);
  const primary = columns.find((c) => c.primary) ?? columns[0];

  useEffect(() => {
    if (rows && Number.parseInt(pageText, 10) > pages) setUrlParams({ page: pages > 1 ? String(pages) : null });
  }, [rows, pageText, pages]);

  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  if (loading || !rows) return <SkeletonList rows={6} />;
  if (rows.length === 0) return <>{empty ?? <EmptyState title="موردی نیست" description="با تغییر فیلترها دوباره نگاه کنید." />}</>;

  const open = (row: T, event: MouseEvent) => {
    if ((event.target as Element).closest('a,button,input,select,label')) return;
    if (window.getSelection()?.toString()) return;
    if (rowHref) router.push(rowHref(row));
    else onRowClick?.(row);
  };
  const clickable = Boolean(rowHref || onRowClick);
  const opener = (row: T, children: ReactNode) =>
    rowHref ? (
      <a className="ui-table-open" href={rowHref(row)}>
        {children}
      </a>
    ) : onRowClick ? (
      <button type="button" className="ui-table-open" onClick={() => onRowClick(row)}>
        {children}
      </button>
    ) : (
      children
    );

  return (
    <div className="ui-table-wrap">
      <div className="ui-table-scroll">
        <table className="ui-table">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {columns.map((c) => {
                const state = sort === c.key ? 'ascending' : sort === `-${c.key}` ? 'descending' : undefined;
                const Icon = state === 'ascending' ? ArrowUpIcon : state === 'descending' ? ArrowDownIcon : ChevronsUpDownIcon;
                return (
                  <th key={c.key} scope="col" aria-sort={state} className={c.align === 'end' ? 'is-end' : undefined} style={{ width: c.width }}>
                    {c.sortValue ? (
                      <button type="button" onClick={() => setUrlParams({ sort: state === 'ascending' ? `-${c.key}` : c.key, page: null })}>
                        {c.header}
                        <Icon size={14} />
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={rowKey(row)} className={clickable ? 'is-action' : undefined} onClick={clickable ? (e) => open(row, e) : undefined}>
                {columns.map((c) => (
                  <td key={c.key} className={cn(c.align === 'end' && 'is-end', c.numeric && 'is-num') || undefined}>
                    {c.key === primary.key ? opener(row, c.cell(row)) : c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="ui-table-cards" aria-label={caption}>
        {visible.map((row) => (
          <li key={rowKey(row)} className={cn(clickable && 'is-action')} onClick={clickable ? (e) => open(row, e) : undefined}>
            <div className="ui-table-card-title">{opener(row, primary.cell(row))}</div>
            <dl>
              {columns
                .filter((c) => c.key !== primary.key && !c.hideOnCard)
                .map((c) => (
                  <div key={c.key}>
                    <dt>{c.header}</dt>
                    <dd>{c.cell(row)}</dd>
                  </div>
                ))}
            </dl>
          </li>
        ))}
      </ul>
      {pages > 1 ? (
        <nav className="ui-pager" aria-label="صفحه‌ها">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setUrlParams({ page: page > 2 ? String(page - 1) : null })}>
            قبلی
          </Button>
          <span>
            {toPersianDigits(page)} از {toPersianDigits(pages)}
          </span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setUrlParams({ page: String(page + 1) })}>
            بعدی
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
