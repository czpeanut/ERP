'use client';

import { taipeiWeekday } from '@erp/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageLoading } from '@/components/common/page-loading';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { isoToTaipei } from '@/lib/calendar-time';
import { formatDate, formatMinuteOfDay, formatWeekdayShort } from '@/lib/format';
import { useApiMutation } from '@/lib/use-api-mutation';
import { cn } from '@/lib/utils';

type Klass = components['schemas']['ClassDto'];
type Conflict = components['schemas']['ConflictDto'];

/**
 * 展開課堂：先預覽（dryRun）展開結果與衝突，沒有衝突才能確認寫入。
 */
export function GenerateSessionsDialog({
  klass,
  teacherNames,
  classroomNames,
  onClose,
}: {
  klass: Klass;
  teacherNames: Map<string, string>;
  classroomNames: Map<string, string>;
  onClose: () => void;
}) {
  const preview = useQuery({
    queryKey: ['class-schedules', klass.id, 'preview'],
    queryFn: async () =>
      unwrap(
        await api.POST('/classes/{classId}/sessions/generate', {
          params: { path: { classId: klass.id } },
          body: { dryRun: true },
        }),
      ),
    gcTime: 0,
  });

  const commit = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/classes/{classId}/sessions/generate', {
          params: { path: { classId: klass.id } },
          body: { dryRun: false },
        }),
      ),
    invalidate: [['sessions'], ['class-schedules', klass.id]],
    successMessage: (r) => `已展開 ${r.sessions.length} 堂課`,
    toastOnError: false,
    onSuccess: onClose,
  });

  const result = preview.data;
  const byIndex = new Map<number, Conflict[]>();
  for (const c of result?.conflicts ?? []) {
    byIndex.set(c.candidateIndex, [...(byIndex.get(c.candidateIndex) ?? []), c]);
  }
  const conflictCount = result?.conflicts.length ?? 0;
  const countMismatch = result && result.sessions.length !== klass.totalSessions;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>展開課堂預覽</DialogTitle>
          <DialogDescription>
            依排課規則從 {formatDate(klass.termStart)} 展開，停課日會自動跳過。確認後才會寫入。
          </DialogDescription>
        </DialogHeader>

        {preview.isPending ? (
          <PageLoading label="計算中…" />
        ) : preview.isError ? (
          <ErrorAlert error={preview.error} />
        ) : result ? (
          <div className="space-y-3">
            {conflictCount > 0 ? (
              <Alert variant="destructive" data-testid="generate-conflicts">
                <AlertTitle>有 {conflictCount} 個衝突，不能寫入</AlertTitle>
                <AlertDescription>請調整排課規則（換時段、老師或教室）後再預覽。</AlertDescription>
              </Alert>
            ) : (
              <Alert>
                <AlertTitle>沒有衝突</AlertTitle>
                <AlertDescription>共 {result.sessions.length} 堂，可以寫入。</AlertDescription>
              </Alert>
            )}
            {countMismatch && (
              <p className="text-sm text-amber-700">
                展開的堂數（{result.sessions.length}）與班級總堂數（{klass.totalSessions}
                ）不同，請確認規則與期間。
              </p>
            )}
            <Table aria-label="展開結果">
              <TableHeader>
                <TableRow>
                  <TableHead>堂次</TableHead>
                  <TableHead>日期</TableHead>
                  <TableHead>時間</TableHead>
                  <TableHead>老師</TableHead>
                  <TableHead>教室</TableHead>
                  <TableHead>衝突</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.sessions.map((s, i) => {
                  const conflicts = byIndex.get(i) ?? [];
                  const start = isoToTaipei(s.startsAt);
                  const end = isoToTaipei(s.endsAt);
                  return (
                    <TableRow key={i} className={cn(conflicts.length > 0 && 'bg-destructive/5')}>
                      <TableCell>第 {s.seq} 堂</TableCell>
                      <TableCell>
                        {formatDate(s.date)}（
                        {formatWeekdayShort(taipeiWeekday(new Date(s.startsAt)))}）
                      </TableCell>
                      <TableCell>
                        {formatMinuteOfDay(start.minute)}–{formatMinuteOfDay(end.minute)}
                      </TableCell>
                      <TableCell>{teacherNames.get(s.teacherId) ?? '—'}</TableCell>
                      <TableCell>
                        {s.classroomId ? (classroomNames.get(s.classroomId) ?? '—') : '—'}
                      </TableCell>
                      <TableCell className="text-destructive">
                        {conflicts.map((c, j) => (
                          <p key={j}>{c.message}</p>
                        ))}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : null}

        {commit.error ? <ErrorAlert error={commit.error} /> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            取消
          </Button>
          <Button
            onClick={() => commit.mutate()}
            disabled={!result || conflictCount > 0 || commit.isPending}
          >
            {commit.isPending ? '寫入中…' : '確認寫入'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
