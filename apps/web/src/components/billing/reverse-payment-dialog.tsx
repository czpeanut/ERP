'use client';

import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorAlert } from '@/components/common/error-alert';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Textarea } from '@/components/ui/textarea';
import { formatDate, formatMoney } from '@/lib/format';
import { PAYMENT_METHOD_LABELS } from '@/lib/labels';
import { useApiMutation } from '@/lib/use-api-mutation';

type Payment = components['schemas']['PaymentDto'];

/**
 * 沖正收款：第一步填原因，第二步再確認一次。
 * 沖正是新增一筆負數收款（原收款不修改、不刪除），沖帳的帳單會回到未付。
 */
export function ReversePaymentDialog({
  payment,
  onClose,
}: {
  payment: Payment;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const reverse = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/payments/{id}/reverse', {
          params: { path: { id: payment.id } },
          body: { reason: reason.trim() },
        }),
      ),
    invalidate: [['payments'], ['invoices'], ['receipts']],
    successMessage: `已沖正 ${formatMoney(payment.amount)} 的收款`,
    toastOnError: false,
    onSuccess: onClose,
  });

  return (
    <>
      <FormDialog
        open={!confirming}
        onOpenChange={(open) => !open && onClose()}
        title="沖正收款"
        description={`${formatDate(payment.businessDate)}・${PAYMENT_METHOD_LABELS[payment.method]}・${formatMoney(payment.amount)}${payment.receipt ? `・收據 ${payment.receipt.number}` : ''}`}
        submitLabel="下一步"
        onSubmit={() => {
          setShowErrors(true);
          if (reason.trim()) setConfirming(true);
        }}
      >
        <p className="text-sm text-muted-foreground">
          沖正會新增一筆 {formatMoney(-payment.amount)}{' '}
          的收款紀錄，原收款保留不變；沖帳的帳單會回到未付狀態。
        </p>
        <Field
          label="沖正原因"
          htmlFor="reverseReason"
          required
          error={showErrors && !reason.trim() ? '請填寫沖正原因' : null}
        >
          <Textarea
            id="reverseReason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
          />
        </Field>
        {reverse.error ? <ErrorAlert error={reverse.error} /> : null}
      </FormDialog>
      <ConfirmDialog
        open={confirming}
        onOpenChange={(open) => !open && setConfirming(false)}
        title={`確定沖正 ${formatMoney(payment.amount)}？`}
        description={`原因：${reason.trim()}。沖正後無法復原，如需重新收款請另外收款。`}
        confirmLabel={reverse.isPending ? '沖正中…' : '確定沖正'}
        destructive
        onConfirm={() => reverse.mutate(undefined, { onError: () => setConfirming(false) })}
      />
    </>
  );
}
