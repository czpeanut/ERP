import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

export interface Job {
  name: string;
  /** 執行間隔（毫秒） */
  intervalMs: number;
  /** 回傳這次處理的筆數 */
  run(now: Date): Promise<number>;
}

/**
 * 簡單的排程器：各模組在 onModuleInit 時 register；應用程式啟動後依間隔執行。
 * 測試環境（VITEST）或 JOBS_DISABLED=true 時不自動執行，可由總部 API 手動觸發。
 * 部署多個 API 實例時，排程內容必須可重複執行（例如用 dedupeKey）。
 */
@Injectable()
export class JobsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(JobsService.name);
  private readonly jobs = new Map<string, Job>();
  private readonly timers: NodeJS.Timeout[] = [];
  private readonly running = new Set<string>();

  register(job: Job): void {
    this.jobs.set(job.name, job);
  }

  names(): string[] {
    return [...this.jobs.keys()].sort();
  }

  /** 立即執行；同一個排程正在執行時略過並回傳 0。 */
  async runNow(name: string, now = new Date()): Promise<number> {
    const job = this.jobs.get(name);
    if (!job) throw new Error(`排程不存在：${name}`);
    if (this.running.has(name)) return 0;
    this.running.add(name);
    try {
      return await job.run(now);
    } finally {
      this.running.delete(name);
    }
  }

  onApplicationBootstrap(): void {
    if (process.env.VITEST || process.env.JOBS_DISABLED === 'true') return;
    for (const job of this.jobs.values()) {
      const timer = setInterval(() => {
        this.runNow(job.name).catch((e: unknown) =>
          this.logger.error(`排程 ${job.name} 失敗：${e instanceof Error ? e.message : String(e)}`),
        );
      }, job.intervalMs);
      timer.unref();
      this.timers.push(timer);
    }
  }

  onModuleDestroy(): void {
    for (const t of this.timers) clearInterval(t);
  }
}
