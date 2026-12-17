import { Loader2 } from 'lucide-react';

export function PageLoading({ label = '載入中…' }: { label?: string }) {
  return (
    <div
      className="flex min-h-40 items-center justify-center gap-2 text-sm text-muted-foreground"
      role="status"
    >
      <Loader2 className="size-4 animate-spin" />
      {label}
    </div>
  );
}
