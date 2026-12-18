'use client';

import { PageHeader } from '@/components/common/page-header';
import { MyTasks } from '@/components/ops/my-tasks';

export default function MyTasksPage() {
  return (
    <>
      <PageHeader
        title="我的任務"
        description="依截止時間排序。分校的任務由班主任或行政任一人繳交即可。"
      />
      <MyTasks />
    </>
  );
}
