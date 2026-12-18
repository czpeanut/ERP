import * as shared from '@erp/shared';
import { describe, expect, it } from 'vitest';
import * as db from './generated/prisma/enums';

// packages/shared 的列舉是前後端共用的契約，必須與資料庫 enum 完全一致。
const pairs = [
  'Role',
  'SchoolLevel',
  'SchedulePlanStatus',
  'DayPart',
  'BookOrderKind',
  'BookOrderStatus',
  'BookMovementKind',
  'ReportPeriod',
  'EnrollmentStatus',
  'PaymentMethod',
  'InvoiceStatus',
  'SessionStatus',
  'AttendanceStatus',
] as const;

describe('列舉與 packages/shared 一致', () => {
  for (const name of pairs) {
    it(name, () => {
      const fromDb = Object.values((db as Record<string, object>)[name]!).sort();
      const fromShared = Object.values((shared as unknown as Record<string, object>)[name]!).sort();
      expect(fromDb).toEqual(fromShared);
    });
  }
});
