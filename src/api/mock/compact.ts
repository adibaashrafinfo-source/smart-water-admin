/** Omit undefined values so optional MySQL-shaped fields stay absent in JSON. */
export function compact<T extends object>(value: T): { [K in keyof T]: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(value).filter(([,v]) => v !== undefined)) as { [K in keyof T]: Exclude<T[K], undefined> };
}
