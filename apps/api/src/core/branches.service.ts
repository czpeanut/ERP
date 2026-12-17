/**
 * 分校服務（擁有者：A3）。其他模組從這裡 import：
 *
 *   import { BranchesService, type BranchInfo } from '../core/branches.service';
 *
 *   const branch = await this.branches.findInfo(branchId, tx);   // 繳費期限、收據字軌
 *   const buffers = await this.branches.travelBufferMinutes([a, b], tx);
 */
export { BranchesService, type BranchInfo } from './branches/branches.service';
