/** GTIN check digit (GS1 mod-10). `body` excludes the check digit. */
export function checkDigit(body: string): string {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const fromRight = body.length - i;
    sum += Number(body[i]) * (fromRight % 2 === 1 ? 3 : 1);
  }
  return String((10 - (sum % 10)) % 10);
}

const isValid = (gtin: string) => checkDigit(gtin.slice(0, -1)) === gtin.slice(-1);

/** Expands an 8-digit UPC-E code to its 12-digit UPC-A form. */
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const [ns, a, b, c, d, e, f, check] = code.split('') as [string, string, string, string, string, string, string, string];
  const body =
    f <= '2' ? `${ns}${a}${b}${f}0000${c}${d}${e}`
    : f === '3' ? `${ns}${a}${b}${c}00000${d}${e}`
    : f === '4' ? `${ns}${a}${b}${c}${d}00000${e}`
    : `${ns}${a}${b}${c}${d}${e}0000${f}`;
  return checkDigit(body) === check ? body + check : null;
}

/**
 * One canonical form per product, so a code scanned as UPC-A and typed as EAN-13 match.
 * Returns EAN-8 as 8 digits and everything else as 13. Null if it is not a valid product code.
 */
export function normalizeBarcode(raw: string, type?: string): string | null {
  const digits = raw.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  if (digits.length === 8) {
    const upcE = expandUpcE(digits);
    if (type === 'upc_e') return upcE && '0' + upcE;
    if (isValid(digits)) return digits;
    return upcE && '0' + upcE;
  }
  if (digits.length < 12 || digits.length > 14 || !isValid(digits)) return null;
  const gtin14 = digits.padStart(14, '0');
  // A leading 1-8 marks a case of the product, not the product itself.
  if (gtin14[0] !== '0') return null;
  return gtin14.slice(1);
}

/** USDA stores the same code with varying leading zeros, and matches only the exact string. */
export function usdaBarcodeForms(code: string): string[] {
  if (code.length === 8) return [code];
  const forms = new Set([code, '0' + code]);
  if (code.startsWith('0')) {
    forms.add(code.slice(1));
    if (code.startsWith('00')) forms.add(code.slice(2));
  }
  return [...forms];
}

export const sameBarcode = (a: string, b: string) => a.replace(/^0+/, '') === b.replace(/^0+/, '');

/** As printed on the package: US codes show 12 digits. */
export const printedBarcode = (code: string) => (code.length === 13 && code.startsWith('0') ? code.slice(1) : code);
