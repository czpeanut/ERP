import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}

/** 對應 API 分頁回應 `{ items, total, page, pageSize }`。 */
export function PaginationBar({ page, pageSize, total, onPageChange }: PaginationBarProps) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
      <span>共 {total.toLocaleString('en-US')} 筆</span>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          aria-label="上一頁"
        >
          <ChevronLeft className="size-4" />
        </Button>
        <span>
          第 {page} / {pageCount} 頁
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= pageCount}
          aria-label="下一頁"
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
