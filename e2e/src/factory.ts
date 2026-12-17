/**
 * 測試資料工廠：透過 @erp/db 直接在資料庫建立資料，比透過 UI 或 API 快很多，
 * 用來準備「測試開始前就該存在」的資料。要驗證的操作本身仍應透過 UI 或 API 進行。
 *
 * 每筆資料都用唯一代碼建立，測試之間互不影響，可平行執行；不刪除資料
 * （帳務紀錄本來就不可刪除，CI 每次都用全新的資料庫）。
 */
import { randomUUID } from 'node:crypto';
import type { PrismaClient, Role } from '@erp/db';

/** 產生唯一代碼，例如 `B-1a2b3c4d5e`。 */
export function uniqueCode(prefix: string): string {
  return `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 10)}`;
}

const day = (s: string) => new Date(`${s}T00:00:00Z`);

export interface BranchInput {
  name?: string;
  county?: string;
  active?: boolean;
  travelBufferMinutes?: number;
}

export interface UserInput {
  name?: string;
  /** 例如 `[{ role: 'STAFF', branchId }]`；HQ_ADMIN 不需要 branchId。 */
  roles?: { role: Role; branchId?: string | null }[];
}

export interface CourseInput {
  name?: string;
  subject?: string;
  gradeLevel?: string;
  defaultHourlyRate?: number | null;
}

export interface ClassInput {
  branchId: string;
  /** 未指定時自動建立一門課程。 */
  courseId?: string;
  name?: string;
  /** 台北日期，YYYY-MM-DD。 */
  termStart?: string;
  termEnd?: string;
  totalSessions?: number;
  capacity?: number;
  status?: 'PLANNED' | 'OPEN' | 'CLOSED';
  /** 預設收費方案的項目（元）；設為 null 則不建立收費方案。 */
  fees?: { tuition: number; material?: number } | null;
}

export interface StudentInput {
  name?: string;
  school?: string;
  grade?: string;
  /** 一併建立主要聯絡人。 */
  guardian?: { name?: string; phone?: string; relation?: string };
}

export class Factory {
  constructor(readonly prisma: PrismaClient) {}

  branch(input: BranchInput = {}) {
    const code = uniqueCode('B');
    return this.prisma.branch.create({
      data: {
        code,
        name: input.name ?? `測試分校 ${code}`,
        county: input.county ?? '臺北市',
        active: input.active ?? true,
        setting: { create: { travelBufferMinutes: input.travelBufferMinutes ?? 30 } },
      },
    });
  }

  user(input: UserInput = {}) {
    const code = uniqueCode('u');
    return this.prisma.user.create({
      data: {
        email: `${code}@e2e.example.com`,
        name: input.name ?? `測試使用者 ${code}`,
        roles: {
          create: (input.roles ?? []).map((r) => ({ role: r.role, branchId: r.branchId ?? null })),
        },
      },
      include: { roles: true },
    });
  }

  /** 總部管理者。 */
  hqAdmin(name = '測試總部') {
    return this.user({ name, roles: [{ role: 'HQ_ADMIN' }] });
  }

  /** 在指定分校擔任某角色的使用者（預設為行政人員）。 */
  staff(branchId: string, role: Role = 'STAFF', name?: string) {
    return this.user({ name, roles: [{ role, branchId }] });
  }

  /** 老師：建立使用者帳號（在各分校有 TEACHER 角色）與 Teacher 資料。 */
  async teacher(input: { name?: string; branchIds?: string[] } = {}) {
    const user = await this.user({
      name: input.name,
      roles: (input.branchIds ?? []).map((branchId) => ({ role: 'TEACHER' as const, branchId })),
    });
    const teacher = await this.prisma.teacher.create({
      data: { userId: user.id, name: input.name ?? user.name },
    });
    return { ...teacher, user };
  }

  /** 老師的每週可授課時段；預設為每天全天、任何分校皆可，排課時不會被「超出可授課時段」擋下。 */
  availability(
    teacherId: string,
    input: {
      branchId?: string | null;
      weekdays?: number[];
      startMinute?: number;
      endMinute?: number;
      effectiveFrom?: string;
    } = {},
  ) {
    return this.prisma.teacherAvailability.createMany({
      data: (input.weekdays ?? [0, 1, 2, 3, 4, 5, 6]).map((weekday) => ({
        teacherId,
        branchId: input.branchId ?? null,
        weekday,
        startMinute: input.startMinute ?? 0,
        endMinute: input.endMinute ?? 24 * 60,
        effectiveFrom: day(input.effectiveFrom ?? '2020-01-01'),
      })),
    });
  }

  course(input: CourseInput = {}) {
    const code = uniqueCode('C');
    return this.prisma.course.create({
      data: {
        code,
        name: input.name ?? `測試課程 ${code}`,
        subject: input.subject ?? '數學',
        gradeLevel: input.gradeLevel ?? '國一',
        defaultHourlyRate: input.defaultHourlyRate === undefined ? 600 : input.defaultHourlyRate,
      },
    });
  }

  classroom(branchId: string, input: { name?: string; capacity?: number } = {}) {
    return this.prisma.classroom.create({
      data: { branchId, name: input.name ?? uniqueCode('R'), capacity: input.capacity ?? 20 },
    });
  }

  /** 班級（含預設收費方案：學費依剩餘堂數比例計算，教材費不比例計算）。 */
  async class(input: ClassInput) {
    const courseId = input.courseId ?? (await this.course()).id;
    const code = uniqueCode('K');
    const fees = input.fees === undefined ? { tuition: 12000, material: 800 } : input.fees;
    return this.prisma.class.create({
      data: {
        branchId: input.branchId,
        courseId,
        code,
        name: input.name ?? `測試班級 ${code}`,
        termStart: day(input.termStart ?? '2027-02-16'),
        termEnd: day(input.termEnd ?? '2027-05-11'),
        totalSessions: input.totalSessions ?? 12,
        capacity: input.capacity ?? 20,
        status: input.status ?? 'OPEN',
        ...(fees
          ? {
              feePlans: {
                create: {
                  name: '一般',
                  isDefault: true,
                  items: {
                    create: [
                      {
                        kind: 'TUITION' as const,
                        name: '學費',
                        amount: fees.tuition,
                        prorate: true,
                      },
                      ...(fees.material
                        ? [
                            {
                              kind: 'MATERIAL' as const,
                              name: '教材費',
                              amount: fees.material,
                              prorate: false,
                            },
                          ]
                        : []),
                    ],
                  },
                },
              },
            }
          : {}),
      },
      include: { feePlans: { include: { items: true } } },
    });
  }

  student(input: StudentInput = {}) {
    const code = uniqueCode('S');
    return this.prisma.student.create({
      data: {
        code,
        name: input.name ?? `測試學生 ${code}`,
        school: input.school,
        grade: input.grade ?? '國一',
        ...(input.guardian
          ? {
              guardians: {
                create: {
                  relation: input.guardian.relation ?? '母',
                  isPrimary: true,
                  guardian: {
                    create: {
                      name: input.guardian.name ?? '測試家長',
                      phone: input.guardian.phone ?? '0900-000-000',
                    },
                  },
                },
              },
            }
          : {}),
      },
    });
  }
}
