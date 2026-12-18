import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable } from '@/components/common/data-table';
import type { BookOrder } from '@/lib/books';
import { formatDate, formatDateTime } from '@/lib/format';
import { OrderKindBadge, OrderStatusBadge } from './book-badges';

/** 叫書單的內容（分校與廠商共用）。 */
export function OrderDetail({ order }: { order: BookOrder }) {
  const info: [string, React.ReactNode][] = [
    ['分校', order.branchName],
    ['廠商', order.vendorName],
    ['類型', <OrderKindBadge key="k" kind={order.kind} />],
    ['狀態', <OrderStatusBadge key="s" status={order.status} />],
    ['叫書人', order.teacherName ? `${order.requestedByName}（講師）` : order.requestedByName],
    ['叫書時間', formatDateTime(order.createdAt)],
    ['預計送出', order.expectedDate ? formatDate(order.expectedDate) : '—'],
    ['送達日', order.deliveredOn ? formatDate(order.deliveredOn) : '—'],
  ];
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">叫書資訊</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm md:grid-cols-4">
            {info.map(([k, v]) => (
              <div key={k}>
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="mt-0.5">{v}</dd>
              </div>
            ))}
          </dl>
          {order.note && (
            <p className="mt-4 rounded-md bg-muted p-3 text-sm whitespace-pre-line">
              備註：{order.note}
            </p>
          )}
        </CardContent>
      </Card>
      <DataTable
        aria-label="叫書明細"
        rows={order.lines}
        rowKey={(l) => l.bookId}
        columns={[
          { header: '學期', cell: (l) => <span className="font-mono">{l.term}</span> },
          { header: '年級', cell: (l) => `${l.grade} 年級` },
          { header: '書名', cell: (l) => l.title },
          { header: '數量', align: 'right', cell: (l) => l.quantity },
        ]}
      />
      <p className="text-right text-sm text-muted-foreground">共 {order.totalQuantity} 本</p>
    </div>
  );
}
