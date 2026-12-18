import type { LucideIcon } from 'lucide-react';
import {
  BookOpen,
  BookCopy,
  ClipboardList,
  ListChecks,
  LineChart,
  NotebookPen,
  Trophy,
  BarChart3,
  Library,
  Truck,
  Building2,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  FileStack,
  Contact,
  DoorOpen,
  GraduationCap,
  House,
  Network,
  Receipt,
  ScrollText,
  School,
  UserCog,
  Users,
  UsersRound,
  Wallet,
} from 'lucide-react';
import type { AccessRule } from '@/lib/auth/permissions';

export interface NavItem extends AccessRule {
  label: string;
  href: string;
  icon: LucideIcon;
  /** 頁面尚未完成時為 false：選單中顯示為「即將推出」、不可點。 */
  ready: boolean;
}

export interface NavGroup {
  label: string | null;
  items: NavItem[];
}

const OFFICE = ['BRANCH_MANAGER', 'STAFF'] as const;

/**
 * 側邊選單。存取條件與後端 API 的 @BranchScoped / @HqOnly 一致；
 * 前端只決定顯示與否，真正的權限由後端檢查。
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: null,
    items: [
      { label: '首頁', href: '/', icon: House, ready: true },
      {
        label: '我的團隊',
        href: '/team',
        icon: UsersRound,
        globalRoles: ['TEAM_LEADER'],
        ready: true,
      },
    ],
  },
  {
    label: '學生',
    items: [
      { label: '學生', href: '/students', icon: GraduationCap, roles: OFFICE, ready: true },
      { label: '家長', href: '/guardians', icon: Users, roles: OFFICE, ready: true },
    ],
  },
  {
    label: '課程與班級',
    items: [
      { label: '班級', href: '/classes', icon: School, roles: OFFICE, ready: true },
      { label: '教室', href: '/classrooms', icon: DoorOpen, roles: OFFICE, ready: true },
      { label: '課程', href: '/courses', icon: BookOpen, hqOnly: true, ready: true },
    ],
  },
  {
    label: '帳務',
    items: [
      { label: '帳單', href: '/invoices', icon: Receipt, roles: OFFICE, ready: true },
      { label: '收款紀錄', href: '/payments', icon: Wallet, roles: OFFICE, ready: true },
    ],
  },
  {
    label: '排課',
    items: [
      { label: '課表', href: '/timetable', icon: CalendarDays, ready: true },
      {
        label: '課表版本',
        href: '/schedule-plans',
        icon: FileStack,
        roles: ['BRANCH_MANAGER', 'STAFF', 'REGION_MANAGER'],
        ready: true,
      },
      {
        label: '我的課表校稿',
        href: '/my-plan-schedules',
        icon: ClipboardCheck,
        roles: ['TEACHER'],
        ready: true,
      },
      { label: '老師', href: '/teachers', icon: Contact, roles: OFFICE, ready: true },
      {
        label: '可授課時段',
        href: '/availability',
        icon: CalendarClock,
        roles: ['BRANCH_MANAGER', 'STAFF', 'TEACHER'],
        ready: true,
      },
    ],
  },
  {
    label: '任務與數據',
    items: [
      { label: '我的任務', href: '/my-tasks', icon: ListChecks, ready: true },
      {
        label: '任務管理',
        href: '/tasks',
        icon: ClipboardList,
        roles: ['REGION_MANAGER'],
        ready: true,
      },
      {
        label: '數據回報',
        href: '/reports',
        icon: NotebookPen,
        roles: OFFICE,
        ready: true,
      },
      {
        label: '回報設定',
        href: '/report-forms',
        icon: LineChart,
        roles: ['REGION_MANAGER'],
        ready: true,
      },
      {
        label: '團隊月報',
        href: '/my-monthly-reports',
        icon: NotebookPen,
        roles: ['TEACHER'],
        ready: true,
      },
      { label: '數據統整', href: '/monthly-stats', icon: Trophy, hqOnly: true, ready: true },
    ],
  },
  {
    label: '書務',
    items: [
      {
        label: '叫書',
        href: '/book-orders',
        icon: BookCopy,
        roles: ['BRANCH_MANAGER', 'STAFF', 'TEACHER'],
        ready: true,
      },
      { label: '書庫', href: '/book-inventory', icon: Library, roles: OFFICE, ready: true },
      { label: '書務統計', href: '/book-stats', icon: BarChart3, hqOnly: true, ready: true },
      { label: '廠商', href: '/vendors', icon: Truck, hqOnly: true, ready: true },
    ],
  },
  {
    label: '系統管理',
    items: [
      { label: '使用者', href: '/users', icon: UserCog, roles: ['BRANCH_MANAGER'], ready: true },
      { label: '分校', href: '/branches', icon: Building2, hqOnly: true, ready: true },
      { label: '組織', href: '/organization', icon: Network, hqOnly: true, ready: true },
      {
        label: '稽核日誌',
        href: '/audit-logs',
        icon: ScrollText,
        roles: ['BRANCH_MANAGER'],
        ready: false,
      },
    ],
  },
];

/** 目前路徑是否屬於這個選單項目（首頁只比對完全相同）。 */
export function isActive(href: string, pathname: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}
