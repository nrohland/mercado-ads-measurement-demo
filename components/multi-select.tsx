"use client";

// Tremor's copy-paste set has no MultiSelect, so this one is built from Tremor's Popover and Checkbox.
import { RiArrowDownSLine } from "@remixicon/react";
import { Checkbox } from "@/components/tremor/Checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/tremor/Popover";
import { cx } from "@/lib/tremor-cx";
import { focusInput } from "@/lib/tremor-focusInput";

type Option = { value: string; label: string };

export function MultiSelect({
  id,
  options,
  selected,
  onChange,
  allLabel,
}: {
  id: string;
  options: Option[];
  selected: string[];
  onChange: (values: string[]) => void;
  allLabel: string;
}) {
  const summary =
    selected.length === 0
      ? allLabel
      : selected.length === 1
        ? options.find((o) => o.value === selected[0])?.label ?? allLabel
        : `${selected.length} seleccionadas`;
  const toggle = (value: string) =>
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          className={cx(
            "flex h-9 w-full items-center justify-between gap-2 truncate rounded-full border px-4 text-left text-sm shadow-card",
            selected.length ? "border-ml-blue/30 bg-ml-blue/10 font-medium text-ml-blue-text" : "border-ml-border bg-white text-ml-text",
            focusInput,
          )}
        >
          <span className="truncate">{summary}</span>
          <RiArrowDownSLine className="size-4 shrink-0 text-current opacity-60" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} className="max-h-72 w-[max(var(--radix-popover-trigger-width),20rem)] overflow-y-auto p-2 [mask-image:linear-gradient(to_bottom,black_88%,transparent)] pb-6">
        <div className="flex items-center justify-between px-2 pb-2">
          <span className="text-xs text-ml-muted">{selected.length === 0 ? "Sin filtro" : `${selected.length} de ${options.length}`}</span>
          <button type="button" className="text-xs font-medium text-ml-blue-text hover:underline" onClick={() => onChange([])}>
            Limpiar
          </button>
        </div>
        <ul className="space-y-0.5">
          {options.map((o) => {
            const checkboxId = `${id}-${o.value}`;
            return (
              <li key={o.value}>
                <label
                  htmlFor={checkboxId}
                  className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-ml-text hover:bg-ml-canvas"
                >
                  <Checkbox id={checkboxId} checked={selected.includes(o.value)} onCheckedChange={() => toggle(o.value)} />
                  <span className="whitespace-normal">{o.label}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
