import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface HudSelectOption<T extends string | number> {
  value: T;
  label: string;
}

interface HudSelectProps<T extends string | number> {
  id?: string;
  label?: string;
  value: T;
  options: Array<HudSelectOption<T>>;
  onChange: (value: T) => void;
  compact?: boolean;
}

export function HudSelect<T extends string | number>({
  id,
  label,
  value,
  options,
  onChange,
  compact = false,
}: HudSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const currentOption = options.find((opt) => opt.value === value);

  return (
    <div ref={containerRef} className="relative w-full">
      {label && (
        <label
          htmlFor={id}
          className="block font-mono text-[11px] uppercase tracking-wider text-slate-300 mb-1.5"
        >
          {label}
        </label>
      )}

      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`chamfer-chip w-full transition-colors text-left ${
          open
            ? "bg-cyan-400"
            : "bg-slate-700/80 hover:bg-cyan-400/70"
        }`}
      >
        <span
          className={`chamfer-chip-inner w-full flex items-center justify-between gap-2 bg-[#040d10] text-slate-100 ${
            compact ? "min-h-[40px] px-2.5 text-xs" : "min-h-[44px] px-3 text-xs"
          }`}
        >
          <span className="truncate font-medium">
            {currentOption ? currentOption.label : String(value)}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-cyan-300 shrink-0 transition-transform duration-150 ${
              open ? "rotate-180" : ""
            }`}
          />
        </span>
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 z-50 rounded-xl bg-[#06181d] border border-cyan-400/50 shadow-[0_14px_34px_rgba(0,0,0,0.95)] p-1.5 max-h-56 overflow-y-auto space-y-0.5 backdrop-blur-md"
        >
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                  active
                    ? "bg-cyan-500/20 text-cyan-100 border border-cyan-400/40 font-semibold"
                    : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {active && <Check className="w-3.5 h-3.5 text-cyan-300 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
