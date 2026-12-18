import type { components } from '@/api/schema';

export type Vendor = components['schemas']['VendorDto'];
export type Book = components['schemas']['BookDto'];
export type BookOrder = components['schemas']['BookOrderDto'];
export type BookOrderStatus = components['schemas']['BookOrderStatus'];
export type BookOrderKind = components['schemas']['BookOrderKind'];
export type BookMovementKind = components['schemas']['BookMovementKind'];
export type BookStock = components['schemas']['BookStockDto'];

export const ORDER_STATUS_LABELS: Record<BookOrderStatus, string> = {
  ORDERED: '已叫書',
  IN_PRODUCTION: '製作中',
  DELIVERED: '已送達',
  CANCELLED: '已取消',
};

export const ORDER_KIND_LABELS: Record<BookOrderKind, string> = {
  INITIAL: '叫書',
  RESTOCK: '補書',
};

export const MOVEMENT_KIND_LABELS: Record<BookMovementKind, string> = {
  RECEIVED: '進書',
  RESTOCKED: '補書',
  ISSUED: '發書',
  CARRIED_FORWARD: '期初結轉',
};

export const bookKeys = {
  vendors: ['vendors'] as const,
  catalog: (term: string) => ['books', 'catalog', term] as const,
  orders: ['books', 'orders'] as const,
  order: (id: string) => ['books', 'orders', id] as const,
  inventory: ['books', 'inventory'] as const,
  vendorOrders: ['vendor', 'orders'] as const,
};

/** 學期代碼：西元年 + S（春，2–7 月）或 F（秋，8–1 月）。 */
export function currentTerm(now = new Date()): string {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  if (m >= 2 && m <= 7) return `${y}S`;
  return m >= 8 ? `${y}F` : `${y - 1}F`;
}

export function nextTerm(term: string): string {
  const y = Number(term.slice(0, 4));
  return term.endsWith('S') ? `${y}F` : `${y + 1}S`;
}

export function previousTerm(term: string): string {
  const y = Number(term.slice(0, 4));
  return term.endsWith('F') ? `${y}S` : `${y - 1}F`;
}

/** 選單用：上一學期、本學期、下兩學期。 */
export function termOptions(now = new Date()): string[] {
  const cur = currentTerm(now);
  const n1 = nextTerm(cur);
  return [previousTerm(cur), cur, n1, nextTerm(n1)];
}

export function termLabel(term: string): string {
  return `${term.slice(0, 4)} ${term.endsWith('S') ? '春季' : '秋季'}`;
}
