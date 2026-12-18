'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page-header';
import { ActiveBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/format';
import { opsKeys, REPORT_PERIOD_LABELS, type ReportForm } from '@/lib/ops';
import { ReportFormDialog } from './report-form-dialog';

/** 數據回報設定（區主任、總部）。 */
export default function ReportFormsPage() {
  const [editing, setEditing] = useState<ReportForm | 'new' | null>(null);
  const forms = useQuery({
    queryKey: opsKeys.reportForms,
    queryFn: async () => unwrap(await api.GET('/report-forms')),
  });
  return (
    <>
      <PageHeader
        title="數據回報"
        description="設定回報名稱、週期與項目；分校每期填寫，可檢視沒有繳交的分校並通知。"
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus className="size-4" />
            新增回報
          </Button>
        }
      />
      <DataTable
        aria-label="回報表"
        rows={forms.data}
        rowKey={(f) => f.id}
        loading={forms.isPending}
        error={forms.error}
        empty="還沒有設定數據回報"
        columns={[
          {
            header: '名稱',
            cell: (f) => (
              <Link href={`/report-forms/${f.id}`} className="font-medium hover:underline">
                {f.name}
              </Link>
            ),
          },
          { header: '週期', cell: (f) => REPORT_PERIOD_LABELS[f.period] },
          { header: '起始日', cell: (f) => formatDate(f.startDate) },
          { header: '項目', cell: (f) => f.items.map((i) => i.label).join('、') },
          { header: '分校數', align: 'right', cell: (f) => f.branches.length },
          { header: '狀態', cell: (f) => <ActiveBadge active={f.active} /> },
          {
            header: '',
            align: 'right',
            cell: (f) => (
              <Button size="sm" variant="outline" onClick={() => setEditing(f)}>
                修改
              </Button>
            ),
          },
        ]}
      />
      {editing && (
        <ReportFormDialog
          form={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
