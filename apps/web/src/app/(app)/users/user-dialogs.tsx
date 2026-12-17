'use client';

import { isGlobalRole, type Role } from '@erp/shared';
import { X } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { OptionSelect } from '@/components/common/entity-selects';
import { ErrorAlert } from '@/components/common/error-alert';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { useBranch } from '@/lib/branch/branch-provider';
import { ROLE_LABELS } from '@/lib/labels';
import { useApiMutation } from '@/lib/use-api-mutation';

type User = components['schemas']['UserDto'];

export const MIN_PASSWORD = 8;

/** 總部指派的角色（不含家長，Phase 3）。 */
const HQ_ROLES: Role[] = [
  'HQ_ADMIN',
  'REGION_MANAGER',
  'BRANCH_MANAGER',
  'STAFF',
  'TEACHER',
  'TEAM_LEADER',
];
/** 分校主任只能指派的角色。 */
export const BRANCH_ROLES = ['STAFF', 'TEACHER'] as const;

export function passwordError(password: string, required: boolean): string | null {
  if (!password) return required ? '請輸入密碼' : null;
  return password.length < MIN_PASSWORD ? `密碼至少 ${MIN_PASSWORD} 個字元` : null;
}

/**
 * 新增使用者。
 * - 總部（scope="hq"）：`POST /users`，可指派任何分校的任何角色，密碼可之後再設。
 * - 分校主任（scope="branch"）：`POST /branch-users`，只能在目前分校指派行政或老師，必須設定初始密碼。
 */
export function CreateUserDialog({
  scope,
  onClose,
}: {
  scope: 'hq' | 'branch';
  onClose: () => void;
}) {
  const { current, branches } = useBranch();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('STAFF');
  const [branchId, setBranchId] = useState(current.id);
  const [showErrors, setShowErrors] = useState(false);

  const errors = {
    email: /^\S+@\S+\.\S+$/.test(email.trim()) ? null : '請輸入有效的電子郵件',
    name: name.trim() ? null : '請輸入姓名',
    password: passwordError(password, scope === 'branch'),
  };
  const hasErrors = Object.values(errors).some(Boolean);

  const create = useApiMutation({
    mutationFn: async () => {
      if (scope === 'branch') {
        return unwrap(
          await api.POST('/branch-users', {
            body: {
              email: email.trim(),
              name: name.trim(),
              password,
              role: role as 'STAFF' | 'TEACHER',
            },
          }),
        );
      }
      return unwrap(
        await api.POST('/users', {
          body: {
            email: email.trim(),
            name: name.trim(),
            password: password || undefined,
            roles: [isGlobalRole(role) ? { role } : { role, branchId }],
          },
        }),
      );
    },
    invalidate: [['users'], ['branch-users']],
    successMessage: '已新增使用者',
    toastOnError: false,
    onSuccess: onClose,
  });

  const roles = scope === 'hq' ? HQ_ROLES : [...BRANCH_ROLES];

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="新增使用者"
      description={
        scope === 'branch' ? `帳號建立在${current.name}；分校主任只能指派行政或老師。` : undefined
      }
      submitting={create.isPending}
      error={create.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!hasErrors) create.mutate();
      }}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="姓名" htmlFor="name" required error={showErrors ? errors.name : null}>
          <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field
          label="電子郵件（登入帳號）"
          htmlFor="email"
          required
          error={showErrors ? errors.email : null}
        >
          <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="角色" htmlFor="role" required>
          <OptionSelect
            id="role"
            value={role}
            onChange={(v) => setRole(v as Role)}
            options={roles.map((r) => ({ id: r, label: ROLE_LABELS[r] }))}
          />
        </Field>
        {scope === 'hq' && !isGlobalRole(role) && (
          <Field label="分校" htmlFor="branchId" required>
            <OptionSelect
              id="branchId"
              value={branchId}
              onChange={setBranchId}
              options={branches.map((b) => ({ id: b.id, label: b.name }))}
            />
          </Field>
        )}
      </div>
      <Field
        label="初始密碼"
        htmlFor="password"
        required={scope === 'branch'}
        error={showErrors ? errors.password : null}
        hint={
          scope === 'hq'
            ? `至少 ${MIN_PASSWORD} 個字元；可留空之後再設定`
            : `至少 ${MIN_PASSWORD} 個字元`
        }
      >
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}

/** 重設密碼。總部用 `/users/{id}/password`，分校主任用 `/branch-users/{id}/password`。 */
export function SetPasswordDialog({
  user,
  scope,
  onClose,
}: {
  user: User;
  scope: 'hq' | 'branch';
  onClose: () => void;
}) {
  const [password, setPassword] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const error = passwordError(password, true);
  const save = useApiMutation({
    mutationFn: async () =>
      unwrap(
        scope === 'hq'
          ? await api.POST('/users/{id}/password', {
              params: { path: { id: user.id } },
              body: { password },
            })
          : await api.POST('/branch-users/{userId}/password', {
              params: { path: { userId: user.id } },
              body: { password },
            }),
      ),
    invalidate: [['users'], ['branch-users']],
    successMessage: `已重設 ${user.name} 的密碼`,
    toastOnError: false,
    onSuccess: onClose,
  });
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`重設 ${user.name} 的密碼`}
      description="重設後，這個帳號已登入的裝置會被登出，登入失敗鎖定也會解除。"
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!error) save.mutate();
      }}
    >
      <Field label="新密碼" htmlFor="newPassword" required error={showErrors ? error : null}>
        <Input
          id="newPassword"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}

/**
 * 總部：編輯基本資料、停用、管理所有分校的角色。
 */
export function HqUserDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const { branches } = useBranch();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [active, setActive] = useState(user.active);
  const [role, setRole] = useState<Role>('STAFF');
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');

  const save = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.PATCH('/users/{id}', {
          params: { path: { id: user.id } },
          body: { name: name.trim(), email: email.trim(), active },
        }),
      ),
    invalidate: [['users']],
    successMessage: '已更新使用者',
    toastOnError: false,
    onSuccess: onClose,
  });
  const addRole = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/users/{id}/roles', {
          params: { path: { id: user.id } },
          body: isGlobalRole(role) ? { role } : { role, branchId },
        }),
      ),
    invalidate: [['users']],
    successMessage: '已新增角色',
    toastOnError: false,
  });
  const removeRole = useApiMutation({
    mutationFn: async (roleId: string) =>
      unwrap(
        await api.DELETE('/users/{id}/roles/{roleId}', {
          params: { path: { id: user.id, roleId } },
        }),
      ),
    invalidate: [['users']],
    successMessage: '已移除角色',
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`使用者：${user.name}`}
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => save.mutate()}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="姓名" htmlFor="uName" required>
          <Input id="uName" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="電子郵件" htmlFor="uEmail" required>
          <Input
            id="uEmail"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id="uActive" checked={active} onCheckedChange={(v) => setActive(v === true)} />
        <Label htmlFor="uActive">啟用（停用後無法登入，已登入的裝置立即登出）</Label>
      </div>
      <Separator />
      <div className="space-y-2">
        <Label>角色</Label>
        <ul className="flex flex-wrap gap-2" aria-label="目前角色">
          {user.roles.length === 0 && <li className="text-sm text-muted-foreground">沒有角色</li>}
          {user.roles.map((r) => (
            <li key={r.id}>
              <Badge variant="secondary" className="gap-1">
                {r.branchName ? `${r.branchName}・` : ''}
                {ROLE_LABELS[r.role]}
                <button
                  type="button"
                  aria-label={`移除 ${r.branchName ?? ''} ${ROLE_LABELS[r.role]}`}
                  onClick={() => removeRole.mutate(r.id)}
                  disabled={removeRole.isPending}
                >
                  <X className="size-3" />
                </button>
              </Badge>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-end gap-2">
          <OptionSelect
            aria-label="新增角色"
            className="w-36"
            value={role}
            onChange={(v) => setRole(v as Role)}
            options={HQ_ROLES.map((r) => ({ id: r, label: ROLE_LABELS[r] }))}
          />
          {!isGlobalRole(role) && (
            <OptionSelect
              aria-label="角色所屬分校"
              className="w-40"
              value={branchId}
              onChange={setBranchId}
              options={branches.map((b) => ({ id: b.id, label: b.name }))}
            />
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => addRole.mutate()}
            disabled={addRole.isPending}
          >
            新增角色
          </Button>
        </div>
        {addRole.error ? <ErrorAlert error={addRole.error} /> : null}
      </div>
    </FormDialog>
  );
}
