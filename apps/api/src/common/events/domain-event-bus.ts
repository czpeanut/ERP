import { Injectable } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import type { Prisma } from '@erp/db';
import type { DomainEventMap, DomainEventName } from './domain-events';

/** 訂閱者收到的內容。`tx` 是發出者的交易，訂閱者的寫入必須用它。 */
export interface DomainEvent<K extends DomainEventName> {
  name: K;
  payload: DomainEventMap[K];
  tx: Prisma.TransactionClient;
  occurredAt: Date;
}

@Injectable()
export class DomainEventBus {
  constructor(private readonly emitter: EventEmitter2) {}

  /**
   * 在目前交易內同步發出事件，等所有訂閱者處理完才返回。
   * 任何訂閱者丟出錯誤，這裡就會丟出同一個錯誤，呼叫端的交易隨之回復。
   */
  async publish<K extends DomainEventName>(
    tx: Prisma.TransactionClient,
    name: K,
    payload: DomainEventMap[K],
  ): Promise<void> {
    const event: DomainEvent<K> = { name, payload, tx, occurredAt: new Date() };
    await this.emitter.emitAsync(name, event);
  }
}

/**
 * 訂閱領域事件。一定要用這個，不要直接用 @OnEvent：
 * @OnEvent 預設會吞掉訂閱者的錯誤（suppressErrors），交易就不會回復。
 *
 * @example
 *   @OnDomainEvent('enrollment.created')
 *   async createInvoice(event: DomainEvent<'enrollment.created'>) { ... event.tx ... }
 */
export const OnDomainEvent = (name: DomainEventName) =>
  OnEvent(name, { async: false, promisify: true, suppressErrors: false });
