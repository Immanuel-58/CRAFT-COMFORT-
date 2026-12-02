export function renumberRows<T extends { sNo: number }>(rows: T[]): T[] {
  return rows.map((row, idx) => ({ ...row, sNo: idx + 1 }));
}

export function insertRowAt<T extends { sNo: number }>(
  rows: T[],
  index: number,
  newRow: T
): T[] {
  const next = [...rows];
  next.splice(Math.max(0, Math.min(index, next.length)), 0, newRow);
  return renumberRows(next);
}

export function duplicateRowAt<T extends { id: string; sNo: number }>(
  rows: T[],
  index: number,
  idPrefix: string
): T[] {
  const src = rows[index];
  if (!src) return rows;
  const copy: T = {
    ...src,
    id: `${idPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  };
  return insertRowAt(rows, index + 1, copy);
}

export function moveRow<T extends { sNo: number }>(
  rows: T[],
  index: number,
  direction: -1 | 1
): T[] {
  const target = index + direction;
  if (target < 0 || target >= rows.length) return rows;
  const next = [...rows];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return renumberRows(next);
}

export function deleteRowAt<T extends { id: string; sNo: number }>(
  rows: T[],
  id: string,
  minRows = 1
): T[] {
  if (rows.length <= minRows) return rows;
  return renumberRows(rows.filter(r => r.id !== id));
}
