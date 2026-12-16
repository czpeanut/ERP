/**
 * 班級服務（擁有者：A3）。其他模組從這裡 import：
 *
 *   import { ClassesService } from '../core/classes.service';
 *
 *   const klass = await this.classes.findInBranch(branchId, classId, tx);
 */
export { ClassesService, type ClassInfo } from './classes/classes.service';
