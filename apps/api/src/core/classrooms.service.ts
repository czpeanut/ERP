/**
 * 教室服務（擁有者：A3）。其他模組從這裡 import：
 *
 *   import { ClassroomsService, type ClassroomInfo } from '../core/classrooms.service';
 *
 *   const room = await this.classrooms.findInBranch(branchId, classroomId, tx);
 *   const names = await this.classrooms.namesByIds(ids, { branchId });
 */
export { ClassroomsService, type ClassroomInfo } from './classrooms/classrooms.service';
