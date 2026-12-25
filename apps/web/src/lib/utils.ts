import { clsx, type ClassValue } from 'clsx';

/** Join class names. Component classes sit in a CSS layer, so utilities already win without merging. */
export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}
