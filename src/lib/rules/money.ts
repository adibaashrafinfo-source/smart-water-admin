/** Round to 2 decimals (money). */
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Lakh grouping: 186400 -> "1,86,400". Decimals shown only when present unless `decimals` is set. */
export function formatLakh(n: number, decimals?: number): string {
  const neg = n < 0;
  const abs = Math.abs(n);
  const fixed = decimals !== undefined ? abs.toFixed(decimals) : String(round2(abs));
  const [int = "0", frac] = fixed.split(".");
  let grouped = int;
  if (int.length > 3) {
    const last3 = int.slice(-3);
    const rest = int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    grouped = `${rest},${last3}`;
  }
  return `${neg ? "-" : ""}${grouped}${frac ? `.${frac}` : ""}`;
}

/** "BDT 1,86,400" */
export const formatBDT = (n: number, decimals?: number) => `BDT ${formatLakh(n, decimals)}`;

const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function below100(n: number) {
  return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ""}`;
}
function below1000(n: number) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} hundred` : "", r ? below100(r) : ""].filter(Boolean).join(" ");
}

/** Indian/Bangladeshi system words: crore, lakh, thousand. */
function intWords(n: number): string {
  if (n === 0) return "zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) parts.push(`${intWords(crore)} crore`);
  if (lakh) parts.push(`${below100(lakh)} lakh`);
  if (thousand) parts.push(`${below100(thousand)} thousand`);
  if (n) parts.push(below1000(n));
  return parts.join(" ");
}

/** 62100 -> "Sixty-two thousand one hundred taka only" */
export function amountInWords(amount: number): string {
  const a = round2(Math.abs(amount));
  const taka = Math.floor(a);
  const paisa = Math.round((a - taka) * 100);
  let s = `${intWords(taka)} taka`;
  if (paisa) s += ` and ${below100(paisa)} paisa`;
  s += " only";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** dd MMM yyyy, e.g. "01 Nov 2026" */
export function formatDate(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return `${String(d.getDate()).padStart(2, "0")} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}
