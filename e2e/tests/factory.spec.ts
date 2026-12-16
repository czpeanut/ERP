import { expect, test } from '../src/fixtures';

// 確認工廠建立的資料彼此關聯正確；之後的流程測試都依賴這些資料。
test('工廠可建立分校、老師、班級、教室與學生', async ({ factory, prisma }) => {
  const branch = await factory.branch();
  const teacher = await factory.teacher({ branchIds: [branch.id] });
  const room = await factory.classroom(branch.id);
  const klass = await factory.class({ branchId: branch.id, fees: { tuition: 9600 } });
  const student = await factory.student({ guardian: { name: '王媽媽' } });

  expect(teacher.user.roles).toEqual([
    expect.objectContaining({ role: 'TEACHER', branchId: branch.id }),
  ]);
  expect(room.branchId).toBe(branch.id);
  expect(klass.feePlans[0]?.items).toEqual([
    expect.objectContaining({ kind: 'TUITION', amount: 9600, prorate: true }),
  ]);
  const guardians = await prisma.studentGuardian.findMany({
    where: { studentId: student.id },
    include: { guardian: true },
  });
  expect(guardians.map((g) => g.guardian.name)).toEqual(['王媽媽']);
});
