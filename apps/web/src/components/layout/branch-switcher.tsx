'use client';

import { Building2 } from 'lucide-react';
import { useBranch } from '@/lib/branch/branch-provider';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export function BranchSwitcher() {
  const { branches, current, switchBranch } = useBranch();

  if (branches.length === 1) {
    return (
      <div className="flex items-center gap-2 text-sm" data-testid="current-branch">
        <Building2 className="size-4 text-muted-foreground" />
        {current.name}
      </div>
    );
  }

  return (
    <Select value={current.id} onValueChange={switchBranch}>
      <SelectTrigger className="w-48" aria-label="切換分校" data-testid="branch-switcher">
        <Building2 className="size-4 text-muted-foreground" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {branches.map((b) => (
          <SelectItem key={b.id} value={b.id}>
            {b.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
