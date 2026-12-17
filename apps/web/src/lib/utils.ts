import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** 合併 Tailwind class，後面的設定覆蓋前面的。 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
