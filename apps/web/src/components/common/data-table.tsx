import { ErrorAlert } from '@/components/common/error-alert';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';

export interface Column<T> {
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  className?: string;
  /** 金額、數字欄位靠右對齊 */
  align?: 'left' | 'right' | 'center';
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: unknown;
  empty?: React.ReactNode;
  onRowClick?: (row: T) => void;
  'aria-label'?: string;
}

const alignClass = { left: 'text-left', right: 'text-right tabular-nums', center: 'text-center' };

/** 列表用表格：處理載入中、錯誤、無資料三種狀態。 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  error,
  empty = '沒有資料',
  onRowClick,
  ...rest
}: DataTableProps<T>) {
  if (error) return <ErrorAlert error={error} />;
  return (
    <div className="rounded-md border bg-background">
      <Table aria-label={rest['aria-label']}>
        <TableHeader>
          <TableRow>
            {columns.map((c, i) => (
              <TableHead key={i} className={cn(alignClass[c.align ?? 'left'], c.className)}>
                {c.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading || !rows ? (
            Array.from({ length: 3 }, (_, i) => (
              <TableRow key={i}>
                {columns.map((_, j) => (
                  <TableCell key={j}>
                    <Skeleton className="h-4 w-full" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : rows.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={columns.length}
                className="h-24 text-center text-muted-foreground"
              >
                {empty}
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row) => (
              <TableRow
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={onRowClick ? 'cursor-pointer' : undefined}
              >
                {columns.map((c, i) => (
                  <TableCell key={i} className={cn(alignClass[c.align ?? 'left'], c.className)}>
                    {c.cell(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
