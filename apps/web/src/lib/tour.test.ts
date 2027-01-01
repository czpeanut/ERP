import { describe, expect, it } from 'vitest';
import { DEMO_ACCOUNTS, TOUR_SCENARIOS } from './tour';

describe('試用導覽', () => {
  it('每一步都用已定義的示範帳號，路徑都是站內路徑', () => {
    for (const s of TOUR_SCENARIOS) {
      expect(s.steps.length).toBeGreaterThan(0);
      for (const step of s.steps) {
        expect(DEMO_ACCOUNTS[step.as]).toBeDefined();
        expect(step.path.startsWith('/')).toBe(true);
      }
    }
  });

  it('情境 ID 不重複', () => {
    const ids = TOUR_SCENARIOS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
