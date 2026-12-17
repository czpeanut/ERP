// 型別檢查用：x-branch-id 不必手動帶入（tsc 會檢查這個檔案）。
import { api } from './client';

export async function _typecheckBranchHeaderIsOptional() {
  await api.GET('/students', { params: { query: { q: '陳' } } });
  await api.GET('/classes/{id}', { params: { path: { id: 'x' } } });
  await api.GET('/branches/current');
  // @ts-expect-error 路徑參數仍然必填
  await api.GET('/classes/{id}', {});
}
