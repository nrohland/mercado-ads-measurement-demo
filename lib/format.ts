// Number and date formatting for es-AR. Values are in USD.
const usd0 = new Intl.NumberFormat("es-AR", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat("es-AR", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
const pct1 = new Intl.NumberFormat("es-AR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct2 = new Intl.NumberFormat("es-AR", { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dec1 = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const shortDate = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const dash = "—";
type N = number | null | undefined;

const minus = (text: string) => text.replace("-", "−");
export const money = (v: N) => (v == null ? dash : minus(usd0.format(v)));
export const money2 = (v: N) => (v == null ? dash : minus(usd2.format(v)));
export const count = (v: N) => (v == null ? dash : int.format(v));
export const percent = (v: N) => (v == null ? dash : minus(pct1.format(v)));
const pct0 = new Intl.NumberFormat("es-AR", { style: "percent", maximumFractionDigits: 0 });
export const percent0 = (v: N) => (v == null ? dash : minus(pct0.format(v)));
/** A non-positive breakeven means the listing loses money even without ads. */
export const breakeven = (v: N) => (v == null ? dash : v <= 0 ? "Sin margen" : percent(v));
export const percent2 = (v: N) => (v == null ? dash : pct2.format(v));
export const multiple = (v: N) => (v == null ? dash : `${dec1.format(v)}x`);
export const compactMoney = (v: number) =>
  minus(Math.abs(v) >= 1000 ? `US$ ${dec1.format(v / 1000)}k` : `US$ ${int.format(v)}`);

const asDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
export const dayLabel = (iso: string) => shortDate.format(asDate(iso)).replace(".", "");
export const fullDate = (iso: string) => longDate.format(asDate(iso)).replace(".", "");
