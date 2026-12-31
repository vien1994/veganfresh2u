export type WeightUnit = 'lb' | 'kg';

const KG_PER_LB = 0.45359237;

export const toKg = (value: number, unit: WeightUnit) => (unit === 'lb' ? value * KG_PER_LB : value);
export const fromKg = (kg: number, unit: WeightUnit) => (unit === 'lb' ? kg / KG_PER_LB : kg);

/** Trims conversion noise: 135 lb stored as kg reads back as 135, not 134.99999. */
export const formatWeight = (kg: number, unit: WeightUnit, digits = 2) => String(+fromKg(kg, unit).toFixed(digits));

export const formatCount = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** Accepts "82,5" as well as "82.5". Null for anything that is not a non-negative number. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!/^\d*\.?\d+$|^\d+\.$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
