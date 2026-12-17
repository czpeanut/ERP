'use client';

import type { Role } from '@erp/shared';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { DataTable } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page-header';
import { PaginationBar } from '@/components/common/pagination-bar';
import { SearchInput } from '@/components/common/search-input';
import { ActiveBadge } from '@/components/common/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { useCurrentUser } from '@/lib/auth/auth-provider';
import { isHqAdmin } from '@/lib/auth/permissions';
import { useBranch } from '@/lib/branch/branch-provider';
import { formatDateTime } from '@/lib/format';
import { ROLE_LABELS } from '@/lib/labels';
import { useApiMutation } from '@/lib/use-api-mutation';
import { useListParams } from '@/lib/use-list-params';
import { BRANCH_ROLES, CreateUserDialog, HqUserDialog, SetPasswordDialog } from './user-dialogs';

type User = components['schemas']['UserDto'];

const PAGE_SIZE = 20;

/**
 * 使用者與角色。
 * - 總部：所有使用者（`/users`），可指派任何分校的任何角色。
 * - 分校主任：目前分校的使用者（`/branch-users`），只能指派行政、老師。
 */
export default function UsersPage() {
  const me = useCurrentUser();
  const { current } = useBranch();
  const scope: 'hq' | 'branch' = isHqAdmin(me) ? 'hq' : 'branch';
  const { page, values, update } = useListParams(['q', 'inactive'] as const);
  const includeInactive = values.inactive === '1';
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [resetting, setResetting] = useState<User | null>(null);

  const query = useQuery({
    queryKey: [scope === 'hq' ? 'users' : 'branch-users', { page, ...values }],
    queryFn: async () => {
      const query = {
        page,
        pageSize: PAGE_SIZE,
        q: values.q || undefined,
        active: includeInactive ? false : undefined,
      };
      return unwrap(
        scope === 'hq'
          ? await api.GET('/users', { params: { query } })
          : await api.GET('/branch-users', { params: { query } }),
      );
    },
  });

  const toggleBranchRole = useApiMutation({
    mutationFn: async ({
      user,
      role,
      on,
    }: {
      user: User;
      role: (typeof BRANCH_ROLES)[number];
      on: boolean;
    }) =>
      unwrap(
        on
          ? await api.PUT('/branch-users/{userId}/roles/{role}', {
              params: { path: { userId: user.id, role } },
            })
          : await api.DELETE('/branch-users/{userId}/roles/{role}', {
              params: { path: { userId: user.id, role } },
            }),
      ),
    invalidate: [['branch-users']],
    successMessage: '已更新角色',
  });

  const hasRole = (u: User, role: Role) =>
    u.roles.some((r) => r.role === role && r.branchId === current.id);

  return (
    <>
      <PageHeader
        title="使用者"
        description={
          scope === 'hq'
            ? '所有分校的帳號與角色。同一個帳號可在不同分校有不同角色；區主任負責的每間分校各指派一次，團隊負責人不綁分校。'
            : `${current.name}的帳號；分校主任可新增行政與老師，並重設他們的密碼。`
        }
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" />
            新增使用者
          </Button>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-4">
        <SearchInput
          value={values.q}
          onChange={(q) => update({ q })}
          placeholder="搜尋姓名或電子郵件"
        />
        <div className="flex items-center gap-2">
          <Checkbox
            id="include-inactive"
            checked={includeInactive}
            onCheckedChange={(v) => update({ inactive: v === true ? '1' : null })}
          />
          <Label htmlFor="include-inactive">包含已停用</Label>
        </div>
      </div>
      <DataTable
        aria-label="使用者列表"
        rows={query.data?.items}
        rowKey={(u) => u.id}
        loading={query.isPending}
        error={query.error}
        empty="沒有使用者"
        columns={[
          {
            header: '姓名',
            cell: (u) => (
              <>
                <p>{u.name}</p>
                <p className="text-xs text-muted-foreground">{u.email}</p>
              </>
            ),
          },
          {
            header: '角色',
            cell: (u) =>
              scope === 'hq' ? (
                <div className="flex flex-wrap gap-1">
                  {u.roles.map((r) => (
                    <Badge key={r.id} variant="secondary">
                      {r.branchName ? `${r.branchName}・` : ''}
                      {ROLE_LABELS[r.role]}
                    </Badge>
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap gap-3">
                  {u.roles
                    .filter(
                      (r) => r.branchId === current.id && !BRANCH_ROLES.includes(r.role as never),
                    )
                    .map((r) => (
                      <Badge key={r.id} variant="secondary">
                        {ROLE_LABELS[r.role]}
                      </Badge>
                    ))}
                  {BRANCH_ROLES.map((role) => (
                    <label key={role} className="flex items-center gap-1 text-sm">
                      <Checkbox
                        aria-label={`${u.name} ${ROLE_LABELS[role]}`}
                        checked={hasRole(u, role)}
                        disabled={toggleBranchRole.isPending || u.id === me.id}
                        onCheckedChange={(v) =>
                          toggleBranchRole.mutate({ user: u, role, on: v === true })
                        }
                      />
                      {ROLE_LABELS[role]}
                    </label>
                  ))}
                </div>
              ),
          },
          {
            header: '密碼',
            cell: (u) =>
              u.lockedUntil && u.lockedUntil > new Date().toISOString() ? (
                <span className="text-destructive">鎖定至 {formatDateTime(u.lockedUntil)}</span>
              ) : u.hasPassword ? (
                '已設定'
              ) : (
                <span className="text-amber-700">未設定</span>
              ),
          },
          { header: '狀態', cell: (u) => <ActiveBadge active={u.active} /> },
          {
            header: <span className="sr-only">操作</span>,
            align: 'right',
            cell: (u) => (
              <div className="flex justify-end gap-1">
                {scope === 'hq' && (
                  <Button variant="ghost" size="sm" onClick={() => setEditing(u)}>
                    編輯
                  </Button>
                )}
                {u.id !== me.id && (
                  <Button variant="ghost" size="sm" onClick={() => setResetting(u)}>
                    重設密碼
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />
      {query.data && (
        <PaginationBar
          page={query.data.page}
          pageSize={query.data.pageSize}
          total={query.data.total}
          onPageChange={(p) => update({ page: p })}
        />
      )}
      {creating && <CreateUserDialog scope={scope} onClose={() => setCreating(false)} />}
      {editing && (
        <HqUserDialog
          key={editing.id}
          user={query.data?.items.find((u) => u.id === editing.id) ?? editing}
          onClose={() => setEditing(null)}
        />
      )}
      {resetting && (
        <SetPasswordDialog user={resetting} scope={scope} onClose={() => setResetting(null)} />
      )}
    </>
  );
}
