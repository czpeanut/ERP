'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { OptionSelect } from '@/components/common/entity-selects';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { PageHeader } from '@/components/common/page-header';
import { ActiveBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { bookKeys, type Vendor } from '@/lib/books';
import { useApiMutation } from '@/lib/use-api-mutation';

/** 廠商管理（總部）：叫書時通知廠商帳號並寄信到廠商信箱。 */
export default function VendorsPage() {
  const [editing, setEditing] = useState<Vendor | 'new' | null>(null);
  const [accountsOf, setAccountsOf] = useState<Vendor | null>(null);
  const vendors = useQuery({
    queryKey: [...bookKeys.vendors, 'all'],
    queryFn: async () =>
      unwrap(await api.GET('/vendors', { params: { query: { includeInactive: true } } })),
  });

  return (
    <>
      <PageHeader
        title="廠商"
        description="書籍的印製廠商。分校叫書時，系統會通知廠商帳號並寄信到廠商信箱。"
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus className="size-4" />
            新增廠商
          </Button>
        }
      />
      <DataTable
        aria-label="廠商"
        rows={vendors.data}
        rowKey={(v) => v.id}
        loading={vendors.isPending}
        error={vendors.error}
        empty="還沒有廠商"
        columns={[
          { header: '名稱', cell: (v) => <span className="font-medium">{v.name}</span> },
          { header: '聯絡人', cell: (v) => v.contactName ?? '—' },
          { header: '電話', cell: (v) => v.phone ?? '—' },
          { header: '叫書信箱', cell: (v) => v.email ?? '—' },
          { header: '狀態', cell: (v) => <ActiveBadge active={v.active} /> },
          {
            header: '',
            align: 'right',
            cell: (v) => (
              <div className="flex justify-end gap-1">
                <Button size="sm" variant="ghost" onClick={() => setAccountsOf(v)}>
                  廠商帳號
                </Button>
                <Button size="sm" variant="outline" onClick={() => setEditing(v)}>
                  編輯
                </Button>
              </div>
            ),
          },
        ]}
      />
      {editing && (
        <VendorDialog
          vendor={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {accountsOf && <AccountsDialog vendor={accountsOf} onClose={() => setAccountsOf(null)} />}
    </>
  );
}

function VendorDialog({ vendor, onClose }: { vendor: Vendor | null; onClose: () => void }) {
  const [name, setName] = useState(vendor?.name ?? '');
  const [contactName, setContactName] = useState(vendor?.contactName ?? '');
  const [phone, setPhone] = useState(vendor?.phone ?? '');
  const [email, setEmail] = useState(vendor?.email ?? '');
  const [active, setActive] = useState(vendor?.active ?? true);
  const save = useApiMutation({
    mutationFn: async () => {
      const body = {
        name: name.trim(),
        contactName: contactName.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
      };
      return vendor
        ? unwrap(
            await api.PATCH('/vendors/{id}', {
              params: { path: { id: vendor.id } },
              body: { ...body, active },
            }),
          )
        : unwrap(await api.POST('/vendors', { body }));
    },
    invalidate: [bookKeys.vendors],
    successMessage: '已儲存',
    toastOnError: false,
    onSuccess: onClose,
  });
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={vendor ? '編輯廠商' : '新增廠商'}
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => save.mutate()}
    >
      <Field label="名稱" htmlFor="v-name" required>
        <Input id="v-name" required value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="聯絡人" htmlFor="v-contact">
        <Input
          id="v-contact"
          value={contactName}
          onChange={(e) => setContactName(e.target.value)}
        />
      </Field>
      <Field label="電話" htmlFor="v-phone">
        <Input id="v-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </Field>
      <Field label="叫書信箱" htmlFor="v-email" hint="叫書、取消時會寄信到這個信箱">
        <Input id="v-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      {vendor && (
        <div className="flex items-center gap-2">
          <Checkbox id="v-active" checked={active} onCheckedChange={(c) => setActive(c === true)} />
          <Label htmlFor="v-active">啟用</Label>
        </div>
      )}
    </FormDialog>
  );
}

function AccountsDialog({ vendor, onClose }: { vendor: Vendor; onClose: () => void }) {
  const [userId, setUserId] = useState('');
  const key = [...bookKeys.vendors, vendor.id, 'accounts'];
  const accounts = useQuery({
    queryKey: key,
    queryFn: async () =>
      unwrap(await api.GET('/vendors/{id}/accounts', { params: { path: { id: vendor.id } } })),
  });
  const candidates = useQuery({
    queryKey: ['users', 'vendor-role'],
    queryFn: async () =>
      unwrap(await api.GET('/users', { params: { query: { pageSize: 100 } } })).items.filter((u) =>
        u.roles.some((r) => r.role === 'VENDOR'),
      ),
  });
  const link = useApiMutation({
    mutationFn: async (id: string) =>
      unwrap(
        await api.PUT('/vendors/{id}/accounts/{userId}', {
          params: { path: { id: vendor.id, userId: id } },
        }),
      ),
    invalidate: [key],
    successMessage: '已連結帳號',
    onSuccess: () => setUserId(''),
  });
  const unlink = useApiMutation({
    mutationFn: async (id: string) =>
      unwrap(
        await api.DELETE('/vendors/{id}/accounts/{userId}', {
          params: { path: { id: vendor.id, userId: id } },
        }),
      ),
    invalidate: [key],
    successMessage: '已解除連結',
  });
  const linked = new Set(accounts.data?.map((a) => a.userId));
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{vendor.name}：廠商帳號</DialogTitle>
          <DialogDescription>
            先在「使用者」建立帳號並指派「廠商」角色，再連結到這家廠商。廠商帳號登入後會進入廠商入口。
          </DialogDescription>
        </DialogHeader>
        <DataTable
          aria-label="廠商帳號"
          rows={accounts.data}
          rowKey={(a) => a.userId}
          loading={accounts.isPending}
          error={accounts.error}
          empty="還沒有連結帳號"
          columns={[
            { header: '姓名', cell: (a) => a.name },
            { header: 'Email', cell: (a) => a.email },
            {
              header: '',
              align: 'right',
              cell: (a) => (
                <Button size="sm" variant="ghost" onClick={() => unlink.mutate(a.userId)}>
                  解除
                </Button>
              ),
            },
          ]}
        />
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Field label="連結帳號" htmlFor="v-account">
              <OptionSelect
                id="v-account"
                value={userId}
                onChange={setUserId}
                loading={candidates.isPending}
                placeholder="選擇「廠商」角色的帳號"
                options={(candidates.data ?? [])
                  .filter((u) => !linked.has(u.id))
                  .map((u) => ({ id: u.id, label: `${u.name}（${u.email}）` }))}
              />
            </Field>
          </div>
          <Button disabled={!userId || link.isPending} onClick={() => link.mutate(userId)}>
            連結
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
