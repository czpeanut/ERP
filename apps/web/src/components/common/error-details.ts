/**
 * 把錯誤回應的 details 轉成可以顯示的項目。details 的內容由各 API 自行決定，
 * 這裡只處理常見形狀：字串清單（驗證錯誤）、{ code, name } 清單（重複資料）、純量值。
 */
export interface DetailItem {
  label: string;
  values: string[];
}

const LABELS: Record<string, string> = {
  errors: '原因',
  candidates: '可能重複的資料',
  conflicts: '衝突的項目',
  constraint: '違反的規則',
  status: '目前狀態',
  capacity: '人數上限',
  activeEnrollmentCount: '目前在讀人數',
};

/** 資料庫約束名稱 → 使用者看得懂的說明 */
const CONSTRAINTS: Record<string, string> = {
  sessions_teacher_no_overlap: '老師同一時段只能上一堂課',
  sessions_classroom_no_overlap: '教室同一時段只能排一堂課',
  branches_code_key: '分校代碼已被使用',
  courses_code_key: '課程代碼已被使用',
  classes_branchId_code_key: '班級代碼在這個分校已被使用',
  classrooms_branchId_name_key: '教室名稱在這個分校已被使用',
  students_code_key: '學號已被使用',
  users_email_key: '電子郵件已被使用',
  user_branch_roles_userId_branchId_role_key: '使用者在這個分校已有此角色',
  daily_closes_branchId_businessDate_key: '這一天已經日結',
};

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: '在讀',
  TRANSFERRED: '已轉班',
  SUSPENDED: '休學',
  WITHDRAWN: '已退班',
  COMPLETED: '已結業',
  PLANNED: '籌備中',
  CLOSED: '已結業',
  PARTIALLY_PAID: '部分付款',
  PAID: '已付清',
  VOID: '已作廢',
};

function describe(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return STATUS_LABELS[value] ?? CONSTRAINTS[value] ?? value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'object') {
    const v = value as Record<string, unknown>;
    const parts = [v.code, v.name, v.message, v.label].filter(
      (x): x is string | number => typeof x === 'string' || typeof x === 'number',
    );
    if (parts.length > 0) return parts.join(' ');
  }
  return null;
}

/** ID 類欄位對使用者沒有意義，不顯示。 */
function isHidden(key: string): boolean {
  return key === 'id' || /Ids?$/.test(key);
}

export function detailItems(details: Record<string, unknown> | undefined): DetailItem[] {
  if (!details) return [];
  const items: DetailItem[] = [];
  for (const [key, raw] of Object.entries(details)) {
    if (isHidden(key)) continue;
    const list = Array.isArray(raw) ? raw : [raw];
    const values = list.map(describe).filter((x): x is string => x !== null);
    if (values.length === 0) continue;
    items.push({ label: LABELS[key] ?? key, values });
  }
  return items;
}
