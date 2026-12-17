import { CircleAlert } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { detailItems } from './error-details';

interface ErrorAlertProps {
  /** API 錯誤、任何例外，或直接給一段訊息。 */
  error: unknown;
  title?: string;
  className?: string;
}

/**
 * 頁面內的錯誤區塊。顯示後端回傳的 message，衝突與驗證錯誤另外列出 details 的內容。
 */
export function ErrorAlert({ error, title, className }: ErrorAlertProps) {
  const message = typeof error === 'string' ? error : toApiError(error).message;
  const items = typeof error === 'string' ? [] : detailItems(toApiError(error).details);
  return (
    <Alert variant="destructive" className={className} data-testid="error-alert">
      <CircleAlert />
      <AlertTitle>{title ?? message}</AlertTitle>
      {(title || items.length > 0) && (
        <AlertDescription>
          {title && <p>{message}</p>}
          {items.length > 0 && <ErrorDetailList items={items} />}
        </AlertDescription>
      )}
    </Alert>
  );
}

export function ErrorDetailList({ items }: { items: ReturnType<typeof detailItems> }) {
  return (
    <dl className="mt-1 space-y-1">
      {items.map((item) => (
        <div key={item.label}>
          <dt className="font-medium">{item.label}</dt>
          <dd>
            <ul className="list-disc pl-5">
              {item.values.map((v, i) => (
                <li key={i}>{v}</li>
              ))}
            </ul>
          </dd>
        </div>
      ))}
    </dl>
  );
}
