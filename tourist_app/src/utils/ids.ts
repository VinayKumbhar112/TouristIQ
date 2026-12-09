let sequenceCounter = 0;

export function createConflictSafeId(prefix = 'tiq'): string {
  sequenceCounter = (sequenceCounter + 1) % 10000;
  const ts = Date.now().toString(36);
  const seq = sequenceCounter.toString(36).padStart(3, '0');
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${ts}_${seq}_${rand}`;
}
