'use client';

import { Plus } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/common/page-header';
import { AssignedTasks, TaskCreateDialog } from '@/components/ops/assigned-tasks';
import { Button } from '@/components/ui/button';

/** 任務管理（總部、區主任）：指派給分校或團隊，追蹤繳交狀況。 */
export default function TasksPage() {
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader
        title="任務管理"
        description="總部可指派給分校或團隊；區主任可指派給負責的分校。"
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" />
            指派任務
          </Button>
        }
      />
      <AssignedTasks detailBase="/tasks" />
      {creating && <TaskCreateDialog onClose={() => setCreating(false)} />}
    </>
  );
}
