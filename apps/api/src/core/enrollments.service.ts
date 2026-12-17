/**
 * 報名服務（擁有者：A3）。其他模組從這裡 import：
 *
 *   import { EnrollmentsService } from '../core/enrollments.service';
 *
 *   const roster = await this.enrollments.activeEnrollmentsOfClass(branchId, classId, tx);
 *   const others = await this.enrollments.activeEnrollmentsOfStudents(studentIds, tx);
 *
 * 「在讀」只算 ACTIVE；休學（SUSPENDED）不算。
 */
export { EnrollmentsService } from './enrollments/enrollments.service';
