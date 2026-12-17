/** Money is integer paise, quantity is integer thousandths, percentages are integer hundredths. */
export interface LineInput { description: string; hsn?: string; itemId?: string | null; unit: string; qty: number; rate: number; discount: number; tax: number }

const div = (n: bigint, d: bigint) => (n * 2n + d) / (d * 2n); // round half up, non-negative
export const toPaise = (rupees: number) => Math.round(rupees * 100);
export const toMilli = (q: number) => Math.round(q * 1000);

export function computeLine(l: LineInput) {
  const qtyMilli = toMilli(l.qty), ratePaise = toPaise(l.rate);
  const discountBp = Math.round(l.discount * 100), taxBp = Math.round(l.tax * 100);
  const taxable = Number(div(BigInt(qtyMilli) * BigInt(ratePaise) * BigInt(10000 - discountBp), 10_000_000n));
  const tax = Number(div(BigInt(taxable) * BigInt(taxBp), 10_000n));
  return { description: l.description, hsn: l.hsn ?? "", itemId: l.itemId ?? null, unit: l.unit, qtyMilli, ratePaise, discountBp, taxBp, taxablePaise: taxable, taxPaise: tax, amountPaise: taxable + tax };
}

export function computeTotals(input: LineInput[], intraState: boolean) {
  const lines = input.map(computeLine);
  const subtotalPaise = lines.reduce((s, l) => s + l.taxablePaise, 0);
  const taxPaise = lines.reduce((s, l) => s + l.taxPaise, 0);
  const cgstPaise = intraState ? Math.floor(taxPaise / 2) : 0;
  return { lines, subtotalPaise, taxPaise, cgstPaise, sgstPaise: intraState ? taxPaise - cgstPaise : 0, igstPaise: intraState ? 0 : taxPaise, totalPaise: subtotalPaise + taxPaise };
}

export const inr = (paise: number) => "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });

/** Indian financial year, April to March, in IST. */
export function financialYear(d = new Date()) {
  const ist = new Date(d.getTime() + 330 * 60000);
  const y = ist.getUTCMonth() >= 3 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
}
export const todayIST = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
