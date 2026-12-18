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

  // ───────────── 組織：品牌、區域、縣市區、團隊 ─────────────
  const brands = await Promise.all(
    ['逸學', '粹學', '達睿', '達學', '學城', '學築'].map((name) =>
      prisma.brand.upsert({ where: { name }, update: {}, create: { name } }),
    ),
  );
  const regionAreas: [string, string[]][] = [
    ['北部', ['臺北', '新北']],
    ['中部', ['台中']],
    ['南部', ['台南', '高雄', '屏東']],
  ];
  const areaIds: Record<string, string> = {};
  const regionIds: Record<string, string> = {};
  for (const [i, [regionName, areaNames]] of regionAreas.entries()) {
    const region = await prisma.region.upsert({
      where: { name: regionName },
      update: {},
      create: { name: regionName, sortOrder: i },
    });
    regionIds[regionName] = region.id;
    for (const [j, name] of areaNames.entries()) {
      const area = await prisma.area.upsert({
        where: { name },
        update: {},
        create: { regionId: region.id, name, sortOrder: j },
      });
      areaIds[name] = area.id;
    }
  }
  await prisma.branch.update({
    where: { id: tpe.id },
    data: { brandId: brands[0]!.id, areaId: areaIds['臺北'] },
  });
  await prisma.branch.update({
    where: { id: ntp.id },
    data: { brandId: brands[0]!.id, areaId: areaIds['新北'] },
  });

  const leaderUser = await user('leader.math@example.com', '北部國中數學負責人');
  const leaderRole = { userId: leaderUser.id, branchId: null, role: 'TEAM_LEADER' as const };
  if (!(await prisma.userBranchRole.findFirst({ where: leaderRole }))) {
    await prisma.userBranchRole.create({ data: leaderRole });
  }
  const mathTeam = await prisma.team.upsert({
    where: {
      regionId_schoolLevel_subject: {
        regionId: regionIds['北部']!,
        schoolLevel: 'JUNIOR',
        subject: '數學',
      },
    },
    update: {},
    create: {
      regionId: regionIds['北部']!,
      schoolLevel: 'JUNIOR',
      subject: '數學',
      name: '北部國中數學',
      leaderId: leaderUser.id,
    },
  });
  await prisma.teamMember.upsert({
    where: { teamId_teacherId: { teamId: mathTeam.id, teacherId: teacher.id } },
    update: {},
    create: { teamId: mathTeam.id, teacherId: teacher.id, isPrimary: true },
  });
  await prisma.teacher.update({ where: { id: teacher.id }, data: { subject: '數學' } });
  for (const name of ['臺北', '新北']) {
    await prisma.teacherArea.upsert({
      where: { teacherId_areaId: { teacherId: teacher.id, areaId: areaIds[name]! } },
      update: {},
      create: { teacherId: teacher.id, areaId: areaIds[name]! },
    });
  }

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

  // 課表版本（排課中）：示範校稿流程，與上面已開班的班級分開
  const plan = await prisma.schedulePlan.upsert({
    where: { branchId_term: { branchId: tpe.id, term: '2027F' } },
    update: {},
    create: {
      branchId: tpe.id,
      term: '2027F',
      name: '2027 秋季課表',
      preferences: {
        create: [
          { weekday: 2, dayPart: 'EVENING', willing: true, note: '國一、國二優先' },
          { weekday: 3, dayPart: 'EVENING', willing: true },
          { weekday: 6, dayPart: 'MORNING', willing: true, note: '週六上午可加開' },
          { weekday: 0, dayPart: 'MORNING', willing: false },
        ],
      },
    },
  });
  await prisma.class.upsert({
    where: { branchId_code: { branchId: tpe.id, code: '2027F-MATH-G8A' } },
    update: {},
    create: {
      branchId: tpe.id,
      courseId: math.id,
      code: '2027F-MATH-G8A',
      name: '2027 秋季 國二數學 A 班',
      termStart: d('2027-09-01'),
      termEnd: d('2028-01-15'),
      totalSessions: 18,
      capacity: 20,
      planId: plan.id,
      schoolLevel: 'JUNIOR',
      grade: 2,
      schedules: {
        create: {
          weekday: 3,
          startMinute: 19 * 60,
          endMinute: 21 * 60,
          teacherId: teacher.id,
          classroomId: room.id,
          effectiveFrom: d('2027-09-01'),
        },
      },
    },
  });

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

  // ───── 書務：廠商、廠商帳號、書單、叫書範例 ─────
  const vendor = await prisma.vendor.upsert({
    where: { name: '大地印刷' },
    update: {},
    create: {
      name: '大地印刷',
      contactName: '林經理',
      phone: '02-2345-6789',
      email: 'orders@vendor.example.com',
    },
  });
  const vendorUser = await user('vendor@example.com', '大地印刷 林經理');
  await prisma.user.update({ where: { id: vendorUser.id }, data: { vendorId: vendor.id } });
  const vendorRole = { userId: vendorUser.id, branchId: null, role: 'VENDOR' as const };
  if (!(await prisma.userBranchRole.findFirst({ where: vendorRole }))) {
    await prisma.userBranchRole.create({ data: vendorRole });
  }
  const bookIds: Record<string, string> = {};
  for (const term of ['2026F', '2027S']) {
    for (const [grade, title] of [
      [1, '國一數學講義'],
      [2, '國二數學講義'],
      [3, '國三數學總複習'],
    ] as const) {
      const book = await prisma.book.upsert({
        where: { teamId_term_grade_title: { teamId: mathTeam.id, term, grade, title } },
        update: {},
        create: { teamId: mathTeam.id, term, grade, title, vendorId: vendor.id, unitPrice: 280 },
      });
      bookIds[`${term}:${grade}`] = book.id;
    }
  }
  if ((await prisma.bookOrder.count({ where: { branchId: tpe.id } })) === 0) {
    // 已送達的叫書（書庫有進書與發書紀錄）
    const delivered = await prisma.bookOrder.create({
      data: {
        branchId: tpe.id,
        vendorId: vendor.id,
        kind: 'INITIAL',
        status: 'DELIVERED',
        requestedById: manager.id,
        expectedDate: d('2026-08-25'),
        confirmedAt: new Date('2026-08-20T02:00:00Z'),
        deliveredOn: d('2026-08-28'),
        deliveredAt: new Date('2026-08-28T02:00:00Z'),
        lines: {
          create: [
            { bookId: bookIds['2026F:1']!, quantity: 30 },
            { bookId: bookIds['2026F:2']!, quantity: 25 },
          ],
        },
      },
    });
    await prisma.bookMovement.createMany({
      data: [
        { bookId: bookIds['2026F:1']!, quantity: 30 },
        { bookId: bookIds['2026F:2']!, quantity: 25 },
      ].map((m) => ({
        ...m,
        branchId: tpe.id,
        kind: 'RECEIVED' as const,
        occurredOn: d('2026-08-28'),
        orderId: delivered.id,
      })),
    });
    await prisma.bookMovement.create({
      data: {
        branchId: tpe.id,
        bookId: bookIds['2026F:1']!,
        kind: 'ISSUED',
        quantity: 26,
        occurredOn: d('2026-09-01'),
        note: '開學發書',
        createdById: manager.id,
      },
    });
    // 等待廠商確認的叫書
    await prisma.bookOrder.create({
      data: {
        branchId: tpe.id,
        vendorId: vendor.id,
        kind: 'INITIAL',
        requestedById: manager.id,
        note: '寒假前送達',
        lines: {
          create: [
            { bookId: bookIds['2027S:1']!, quantity: 30 },
            { bookId: bookIds['2027S:2']!, quantity: 25 },
          ],
        },
      },
    });
  }

  // ───── 任務與數據回報：區主任、任務、回報表、團隊月報 ─────
  const regionManager = await user('region.north@example.com', '北區主任');
  for (const b of [tpe, ntp]) {
    const r = { userId: regionManager.id, branchId: b.id, role: 'REGION_MANAGER' as const };
    if (!(await prisma.userBranchRole.findFirst({ where: r }))) {
      await prisma.userBranchRole.create({ data: r });
    }
  }
  const taipeiToday = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
  const monthShift = (n: number) => {
    const [y, m] = taipeiToday.split('-').map(Number) as [number, number];
    const idx = y * 12 + (m - 1) + n;
    return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
  };
  const inDays = (n: number) => new Date(Date.now() + n * 86_400_000);
  if (
    (await prisma.task.count({
      where: { createdById: { in: [hq.id, regionManager.id, leaderUser.id] } },
    })) === 0
  ) {
    await prisma.task.create({
      data: {
        title: '上傳月考考卷（數學、英文）',
        description: '請上傳本次月考的數學、英文考卷掃描檔。',
        link: 'https://drive.google.com/drive/folders/example',
        dueAt: inDays(10),
        createdById: regionManager.id,
        assignments: { create: [{ branchId: tpe.id }, { branchId: ntp.id }] },
      },
    });
    await prisma.task.create({
      data: {
        title: '繳交寒假課程規劃',
        dueAt: inDays(30),
        createdById: hq.id,
        assignments: { create: [{ teamId: mathTeam.id }, { branchId: tpe.id }] },
      },
    });
    await prisma.task.create({
      data: {
        title: '交下學期講義初稿',
        dueAt: inDays(5),
        createdById: leaderUser.id,
        assignments: { create: [{ userId: teacherUser.id }] },
      },
    });
  }
  if ((await prisma.reportForm.count({ where: { createdById: regionManager.id } })) === 0) {
    const form = await prisma.reportForm.create({
      data: {
        name: '每月招生回報',
        period: 'MONTHLY',
        startDate: d(`${monthShift(-14)}-01`),
        createdById: regionManager.id,
        items: {
          create: [
            { label: '新生人數', unit: '人', sortOrder: 0 },
            { label: '試聽人數', unit: '人', sortOrder: 1 },
            { label: '退班人數', unit: '人', sortOrder: 2 },
          ],
        },
        branches: { create: [{ branchId: tpe.id }, { branchId: ntp.id }] },
      },
      include: { items: { orderBy: { sortOrder: 'asc' } } },
    });
    const submit = async (branchId: string, month: string, vals: number[], by: string) =>
      prisma.reportSubmission.create({
        data: {
          formId: form.id,
          branchId,
          periodStart: d(`${month}-01`),
          submittedById: by,
          values: { create: form.items.map((it, i) => ({ itemId: it.id, value: vals[i]! })) },
        },
      });
    await submit(tpe.id, monthShift(-12), [10, 25, 2], manager.id);
    await submit(tpe.id, monthShift(-1), [14, 30, 1], manager.id);
    await submit(tpe.id, monthShift(0), [12, 28, 2], manager.id);
    await submit(ntp.id, monthShift(-12), [8, 18, 3], staff.id);
    await submit(ntp.id, monthShift(-1), [6, 15, 4], staff.id);
  }
  for (const [month, students, trials, retained] of [
    [monthShift(-13), 30, 6, 24],
    [monthShift(-12), 32, 5, 26],
    [monthShift(-2), 34, 8, 28],
  ] as const) {
    await prisma.teacherMonthlyReport.upsert({
      where: {
        teacherId_teamId_month: {
          teacherId: teacher.id,
          teamId: mathTeam.id,
          month: d(`${month}-01`),
        },
      },
      update: {},
      create: {
        teacherId: teacher.id,
        teamId: mathTeam.id,
        month: d(`${month}-01`),
        students,
        trials,
        retained,
      },
    });
  }

  console.log(
    'Seed 完成：2 個分校、8 個帳號（含團隊負責人、廠商、區主任）、3 個任務、1 份數據回報、1 家廠商、6 本書、2 張叫書單、6 個品牌、3 個區域、1 個團隊、1 位老師、2 門課程、2 個班級、1 份課表版本、1 位學生',
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
