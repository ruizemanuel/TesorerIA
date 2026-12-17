/** "Lucas", " lucás ", "LUCAS" and "Luc<zero-width space>as" have the same key. */
function nameKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\p{M}\p{Cf}]+/gu, "")
    .replace(/\s+/gu, " ")
    .trim()
    .toLowerCase();
}

export function sameName(a: string, b: string): boolean {
  const key = nameKey(a);
  return key !== "" && key === nameKey(b);
}
