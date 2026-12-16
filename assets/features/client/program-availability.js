// Dates and historical week counts never expire an assigned program.
export function availableProgram(program) {
  return ['actief', 'afgerond', 'vorig', 'pauze'].includes(String(program?.status || '').toLowerCase());
}
