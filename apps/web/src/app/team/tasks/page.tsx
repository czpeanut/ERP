'use client';

import { Plus } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/common/page-header';
import { AssignedTasks, TaskCreateDialog } from '@/components/ops/assigned-tasks';
import { MyTasks } from '@/components/ops/my-tasks';
import { Button } from '@/components/ui/button';

/** 團隊負責人：總部交給團隊的任務，以及指派給講師的任務。 */
export default function TeamTasksPage() {
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader title="團隊的任務" description="總部指派給團隊的任務，由團隊負責人繳交。" />
      <MyTasks empty="目前沒有需要繳交的任務" />
      <div className="mt-10 mb-4 flex items-end justify-between">
        <h2 className="text-lg font-semibold">指派給講師的任務</h2>
        <Button onClick={() => setCreating(true)}>
          <Plus className="size-4" />
          指派給講師
        </Button>
      </div>
      <AssignedTasks detailBase="/team/tasks" />
      {creating && <TaskCreateDialog onClose={() => setCreating(false)} />}
    </>
  );
}
