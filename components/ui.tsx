// Small presentational components following the Andes UI-inspired tokens in app/globals.css.
import { cx } from "@/lib/tremor-cx";

export function Panel({ className, children, ...props }: React.ComponentPropsWithoutRef<"section">) {
  return (
    <section className={cx("rounded-md border border-ml-border bg-white p-5 shadow-card", className)} {...props}>
      {children}
    </section>
  );
}

export function PanelTitle({ title, subtitle }: { title: string; subtitle?: React.ReactNode }) {
  return (
    <div className="mb-4">
      <h2 className="text-base font-semibold text-ml-text">{title}</h2>
      {subtitle && <p className="mt-0.5 text-sm text-ml-muted">{subtitle}</p>}
    </div>
  );
}

export type Tone = "positive" | "negative" | "warning" | "info" | "neutral" | "navy";

const TONES: Record<Tone, string> = {
  positive: "bg-ml-green-bg text-ml-green-text",
  negative: "bg-ml-red/10 text-ml-red-text",
  warning: "bg-ml-orange/10 text-ml-orange-text",
  info: "bg-ml-blue/10 text-ml-blue-text",
  neutral: "bg-black/5 text-ml-muted",
  navy: "bg-ml-navy text-white",
};

export function Pill({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cx("tabular inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium", TONES[tone], className)}>
      {children}
    </span>
  );
}

/** Read-only toggle that shows whether a campaign is active. */
export function StatusSwitch({ on, label }: { on: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-2" title={`${label} (solo lectura)`}>
      <span
        role="switch"
        aria-checked={on}
        aria-readonly="true"
        aria-label={label}
        className={cx("relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors", on ? "bg-ml-blue" : "bg-gray-300")}
      >
        <span className={cx("absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition-transform", on ? "translate-x-4" : "translate-x-0.5")} />
      </span>
      <span className="text-xs text-ml-muted">{on ? "Activa" : "Finalizada"}</span>
    </span>
  );
}
