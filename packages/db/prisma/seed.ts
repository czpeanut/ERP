/**
 * 開發用測試資料。可重複執行（以固定的代碼 upsert）。
 *
 * 注意：退費規則是「範本」數值，正式上線前必須依各分校所在縣市的
 * 短期補習班設立及管理規定核對後再設定。
 */
import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { createPrismaClient } from '../src';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const prisma = createPrismaClient();

const d = (s: string) => new Date(`${s}T00:00:00Z`);

async function main() {
  const branches = await Promise.all(
    [
      { code: 'TPE-01', name: '台北總校', county: '臺北市' },
      { code: 'NTP-01', name: '板橋分校', county: '新北市' },
    ].map((b) =>
      prisma.branch.upsert({
        where: { code: b.code },
        update: {},
        create: { ...b, setting: { create: { travelBufferMinutes: 30 } } },
      }),
    ),
  );
  const [tpe, ntp] = branches as [(typeof branches)[0], (typeof branches)[0]];

  for (const b of branches) {
    const exists = await prisma.refundRule.findFirst({ where: { branchId: b.id } });
    if (!exists) {
      await prisma.refundRule.create({
        data: {
          branchId: b.id,
          name: `${b.county} 範本（待核對）`,
          effectiveFrom: d('2026-01-01'),
          tiers: {
            create: [
              { seq: 1, kind: 'BEFORE_START', refundBasisPoints: 9000 },
              {
                seq: 2,
                kind: 'ELAPSED_AT_MOST',
                elapsedNum: 1,
                elapsedDen: 3,
                refundBasisPoints: 5000,
              },
            ],
          },
        },
      });
    }
  }

  const user = (email: string, name: string) =>
    prisma.user.upsert({ where: { email }, update: {}, create: { email, name } });

  const hq = await user('hq@example.com', '總部管理者');
  const manager = await user('manager.tpe@example.com', '台北主任');
  const staff = await user('staff.ntp@example.com', '板橋行政');
  const teacherUser = await user('teacher.wang@example.com', '王老師');

  const roles = [
    { userId: hq.id, branchId: null, role: 'HQ_ADMIN' as const },
    { userId: manager.id, branchId: tpe.id, role: 'BRANCH_MANAGER' as const },
    { userId: staff.id, branchId: ntp.id, role: 'STAFF' as const },
    { userId: teacherUser.id, branchId: tpe.id, role: 'TEACHER' as const },
    { userId: teacherUser.id, branchId: ntp.id, role: 'TEACHER' as const },
  ];
  for (const r of roles) {
    const exists = await prisma.userBranchRole.findFirst({ where: r });
    if (!exists) await prisma.userBranchRole.create({ data: r });
  }

  const teacher = await prisma.teacher.upsert({
    where: { userId: teacherUser.id },
    update: {},
    create: { userId: teacherUser.id, name: '王老師', phone: '0912-000-001' },
  });

  const math = await prisma.course.upsert({
    where: { code: 'MATH-G7' },
    update: {},
    create: {
      code: 'MATH-G7',
      name: '國一數學',
      subject: '數學',
      gradeLevel: '國一',
      defaultHourlyRate: 600,
    },
  });
  await prisma.course.upsert({
    where: { code: 'ENG-G7' },
    update: {},
    create: {
      code: 'ENG-G7',
      name: '國一英文',
      subject: '英文',
      gradeLevel: '國一',
      defaultHourlyRate: 550,
    },
  });

  const room = await prisma.classroom.upsert({
    where: { branchId_name: { branchId: tpe.id, name: 'A101' } },
    update: {},
    create: { branchId: tpe.id, name: 'A101', capacity: 20 },
  });
  await prisma.classroom.upsert({
    where: { branchId_name: { branchId: ntp.id, name: '201' } },
    update: {},
    create: { branchId: ntp.id, name: '201', capacity: 15 },
  });

  const klass = await prisma.class.upsert({
    where: { branchId_code: { branchId: tpe.id, code: '2027S-MATH-G7A' } },
    update: {},
    create: {
      branchId: tpe.id,
      courseId: math.id,
      code: '2027S-MATH-G7A',
      name: '2027 春季 國一數學 A 班',
      termStart: d('2027-02-16'),
      termEnd: d('2027-05-11'),
      totalSessions: 12,
      capacity: 20,
      status: 'OPEN',
      schedules: {
        create: {
          weekday: 2,
          startMinute: 19 * 60,
          endMinute: 21 * 60,
          teacherId: teacher.id,
          classroomId: room.id,
          effectiveFrom: d('2027-02-16'),
        },
      },
      feePlans: {
        create: {
          name: '一般',
          isDefault: true,
          items: {
            create: [
              { kind: 'TUITION', name: '學費', amount: 12000, prorate: true },
              { kind: 'MATERIAL', name: '教材費', amount: 800, prorate: false },
            ],
          },
        },
      },
    },
  });

  const rateExists = await prisma.teacherRate.findFirst({
    where: { teacherId: teacher.id, classId: klass.id },
  });
  if (!rateExists) {
    await prisma.teacherRate.create({
      data: {
        teacherId: teacher.id,
        classId: klass.id,
        hourlyRate: 700,
        effectiveFrom: d('2027-01-01'),
      },
    });
  }

  const student = await prisma.student.upsert({
    where: { code: 'S0001' },
    update: {},
    create: { code: 'S0001', name: '陳小明', school: '某某國中', grade: '國一' },
  });
  const guardianExists = await prisma.studentGuardian.findFirst({
    where: { studentId: student.id },
  });
  if (!guardianExists) {
    await prisma.studentGuardian.create({
      data: {
        relation: '母',
        isPrimary: true,
        student: { connect: { id: student.id } },
        guardian: { create: { name: '陳媽媽', phone: '0922-000-001' } },
      },
    });
  }

  console.log('Seed 完成：2 個分校、4 個帳號、1 位老師、2 門課程、1 個班級、1 位學生');
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
