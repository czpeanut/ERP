import { Badge } from '@/components/ui/badge';
import {
  ORDER_KIND_LABELS,
  ORDER_STATUS_LABELS,
  type BookOrderKind,
  type BookOrderStatus,
} from '@/lib/books';
import { cn } from '@/lib/utils';

const TONE: Record<BookOrderStatus, string> = {
  ORDERED: 'border-amber-200 bg-amber-50 text-amber-800',
  IN_PRODUCTION: 'border-sky-200 bg-sky-50 text-sky-800',
  DELIVERED: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  CANCELLED: 'border-slate-200 bg-slate-50 text-slate-600',
};

export function OrderStatusBadge({ status }: { status: BookOrderStatus }) {
  return (
    <Badge variant="outline" className={cn(TONE[status])}>
      {ORDER_STATUS_LABELS[status]}
    </Badge>
  );
}

export function OrderKindBadge({ kind }: { kind: BookOrderKind }) {
  return (
    <Badge variant={kind === 'INITIAL' ? 'secondary' : 'outline'}>{ORDER_KIND_LABELS[kind]}</Badge>
  );
}
