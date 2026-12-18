'use client';

import { useParams } from 'next/navigation';
import { TaskDetail } from '@/components/ops/task-detail';

export default function TeamTaskPage() {
  const { id } = useParams<{ id: string }>();
  return <TaskDetail id={id} backHref="/team/tasks" />;
}
