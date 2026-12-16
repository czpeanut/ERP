/**
 * 排課模組給其他模組使用的課堂查詢（擁有者：A2）。其他模組從這裡 import：
 *
 *   import { SessionQueriesModule, SessionQueriesService } from '../scheduling/sessions.service';
 *
 *   // 模組：imports: [SessionQueriesModule]
 *   const seq = await this.sessionQueries.nextUnheldSessionSeq(branchId, classId, new Date(), tx);
 *
 * 用獨立的 SessionQueriesModule 而不是 SchedulingModule：SchedulingModule 會 import CoreModule
 * （使用 ClassesService），CoreModule 再 import SchedulingModule 會形成循環相依。
 */
export {
  SessionQueriesModule,
  SessionQueriesService,
} from './session-queries/session-queries.service';
