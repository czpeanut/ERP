import type { EnrollmentStatus } from '@erp/shared';
import type { components } from '@/api/schema';
import { Badge } from '@/components/ui/badge';
import { CLASS_STATUS_LABELS, ENROLLMENT_STATUS_LABELS, INVOICE_STATUS_LABELS } from '@/lib/labels';
import { cn } from '@/lib/utils';

type ClassStatus = components['schemas']['ClassStatus'];
type InvoiceStatus = components['schemas']['InvoiceStatus'];

const tone = {
  green: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  blue: 'border-sky-200 bg-sky-50 text-sky-800',
  gray: 'border-slate-200 bg-slate-50 text-slate-600',
  amber: 'border-amber-200 bg-amber-50 text-amber-800',
};

const CLASS_TONE: Record<ClassStatus, keyof typeof tone> = {
  PLANNED: 'blue',
  OPEN: 'green',
  CLOSED: 'gray',
};

const ENROLLMENT_TONE: Record<EnrollmentStatus, keyof typeof tone> = {
  ACTIVE: 'green',
  SUSPENDED: 'amber',
  TRANSFERRED: 'gray',
  WITHDRAWN: 'gray',
  COMPLETED: 'blue',
};

export function ClassStatusBadge({ status }: { status: ClassStatus }) {
  return (
    <Badge variant="outline" className={cn(tone[CLASS_TONE[status]])}>
      {CLASS_STATUS_LABELS[status]}
    </Badge>
  );
}

export function EnrollmentStatusBadge({ status }: { status: EnrollmentStatus }) {
  return (
    <Badge variant="outline" className={cn(tone[ENROLLMENT_TONE[status]])}>
      {ENROLLMENT_STATUS_LABELS[status]}
    </Badge>
  );
}

export function ActiveBadge({ active }: { active: boolean }) {
  return (
    <Badge variant="outline" className={cn(tone[active ? 'green' : 'gray'])}>
      {active ? '啟用' : '停用'}
    </Badge>
  );
}

const INVOICE_TONE: Record<InvoiceStatus, keyof typeof tone> = {
  OPEN: 'amber',
  PARTIALLY_PAID: 'blue',
  PAID: 'green',
  VOID: 'gray',
};

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  return (
    <Badge variant="outline" className={cn(tone[INVOICE_TONE[status]])}>
      {INVOICE_STATUS_LABELS[status]}
    </Badge>
  );
}
