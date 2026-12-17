'use client';

import { useState } from 'react';
import type { components } from '@/api/schema';
import { ErrorAlert } from '@/components/common/error-alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { formatDateTime } from '@/lib/format';
import { PLAN_STATUS_LABELS } from '@/lib/schedule-plans';
import type { ApiError } from '@/api/errors';

type Comment = components['schemas']['PlanCommentDto'];

/** 署名的校稿意見；只有校稿階段可以新增，送出後不可修改。 */
export function PlanComments({
  comments,
  canWrite,
  submitting,
  error,
  onSubmit,
}: {
  comments: Comment[];
  canWrite: boolean;
  submitting: boolean;
  error: ApiError | null;
  onSubmit: (body: string, reset: () => void) => void;
}) {
  const [body, setBody] = useState('');
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">校稿意見</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {comments.length === 0 ? (
          <p className="text-sm text-muted-foreground">還沒有意見</p>
        ) : (
          <ul className="space-y-3" aria-label="校稿意見">
            {comments.map((c) => (
              <li key={c.id} className="rounded-md border p-3 text-sm">
                <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{c.authorName}</span>
                  <span>{PLAN_STATUS_LABELS[c.stage]}</span>
                  <span>{formatDateTime(c.createdAt)}</span>
                </div>
                <p className="whitespace-pre-wrap">{c.body}</p>
              </li>
            ))}
          </ul>
        )}
        {canWrite && (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (body.trim()) onSubmit(body.trim(), () => setBody(''));
            }}
          >
            <Textarea
              aria-label="新增校稿意見"
              placeholder="寫下校稿意見（會署名，送出後不可修改）"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={3}
            />
            {error && <ErrorAlert error={error} />}
            <Button type="submit" size="sm" disabled={submitting || !body.trim()}>
              送出意見
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
