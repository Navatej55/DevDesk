"use client";

import * as React from "react";
import { Select as SelectPrimitive } from "@base-ui/react/select";
import { cn } from "cn";
import { Check, ChevronsUpDown } from "lucide-react";

const EMPTY_VALUE_SENTINEL = "__devdesk_empty_option__";

export interface AppSelectOption<TValue extends string = string> {
  value: TValue;
  label: string;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
  iconClassName?: string;
  dotColor?: string;
  avatarText?: string;
  disabled?: boolean;
}

export interface AppSelectProps<TValue extends string = string> {
  value: TValue;
  onValueChange: (nextValue: TValue) => void;
  options: ReadonlyArray<AppSelectOption<TValue>>;
  placeholder?: string;
  prefix?: string;
  id?: string;
  name?: string;
  ariaLabel?: string;
  disabled?: boolean;
  required?: boolean;
  invalid?: boolean;
  size?: "xs" | "sm" | "md";
  triggerVariant?: "default" | "subtle" | "ghost";
  fullWidth?: boolean;
  align?: "start" | "center" | "end";
  modal?: boolean;
  className?: string;
  contentClassName?: string;
}

const TRIGGER_SIZE_CLASSES = {
  xs: "h-6 gap-1.5 rounded-sm px-2 text-[11px]",
  sm: "h-8 gap-2 rounded-md px-2.5 text-xs",
  md: "h-9 gap-2 rounded-md px-3 text-[13px]",
} as const;

const TRIGGER_VARIANT_CLASSES = {
  default:
    "border border-input bg-card text-foreground shadow-xs hover:bg-accent/50",
  subtle:
    "border border-border bg-surface-sunken/70 text-foreground hover:bg-accent",
  ghost:
    "border border-transparent bg-transparent text-foreground hover:bg-accent",
} as const;

function toInternalValue(value: string): string | null {
  return value === "" ? EMPTY_VALUE_SENTINEL : value;
}

function fromInternalValue<TValue extends string>(value: string | null): TValue {
  if (value === null || value === EMPTY_VALUE_SENTINEL) {
    return "" as TValue;
  }
  return value as TValue;
}

export function AppSelect<TValue extends string = string>({
  value,
  onValueChange,
  options,
  placeholder = "Select...",
  prefix,
  id,
  name,
  ariaLabel,
  disabled = false,
  required = false,
  invalid = false,
  size = "sm",
  triggerVariant = "default",
  fullWidth = false,
  align = "start",
  modal = false,
  className,
  contentClassName,
}: AppSelectProps<TValue>) {
  const internalValue = React.useMemo(() => {
    const matched = options.some((opt) => opt.value === value);
    if (!matched && value === "") {
      return null;
    }
    return toInternalValue(value);
  }, [options, value]);

  const itemsMap = React.useMemo(() => {
    return options.map((opt) => ({
      value: toInternalValue(opt.value) as string,
      label: opt.label,
    }));
  }, [options]);

  const selectedOption = options.find((opt) => opt.value === value);
  const SelectedIcon = selectedOption?.icon;

  return (
    <SelectPrimitive.Root<string>
      value={internalValue}
      onValueChange={(next) => {
        onValueChange(fromInternalValue<TValue>(next));
      }}
      items={itemsMap}
      disabled={disabled}
      required={required}
      name={name}
      id={id}
      modal={modal}
    >
      <SelectPrimitive.Trigger
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        data-slot="app-select-trigger"
        className={cn(
          "inline-flex min-w-0 items-center justify-between font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow] duration-150 outline-none select-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-55 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 data-popup-open:border-ring data-popup-open:ring-2 data-popup-open:ring-ring/30",
          TRIGGER_SIZE_CLASSES[size],
          TRIGGER_VARIANT_CLASSES[triggerVariant],
          fullWidth ? "w-full" : "w-auto max-w-full",
          className,
        )}
      >
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          {prefix ? (
            <span className="shrink-0 font-normal text-muted-foreground">
              {prefix}
            </span>
          ) : null}
          {selectedOption?.dotColor ? (
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: selectedOption.dotColor }}
              aria-hidden="true"
            />
          ) : selectedOption?.avatarText ? (
            <span
              className={cn(
                "flex shrink-0 items-center justify-center rounded-full border border-border bg-secondary font-mono font-semibold text-secondary-foreground",
                size === "xs" ? "h-4 w-4 text-[8px]" : "h-5 w-5 text-[9px]",
              )}
              aria-hidden="true"
            >
              {selectedOption.avatarText}
            </span>
          ) : SelectedIcon ? (
            <SelectedIcon
              className={cn(
                "shrink-0 text-muted-foreground",
                size === "xs" ? "h-3 w-3" : "h-3.5 w-3.5",
                selectedOption?.iconClassName,
              )}
              aria-hidden="true"
            />
          ) : null}
          <SelectPrimitive.Value
            className={cn(
              "truncate",
              !selectedOption && "font-normal text-muted-foreground",
            )}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </SelectPrimitive.Value>
        </span>

        <SelectPrimitive.Icon className="ml-1 shrink-0 text-muted-foreground/80">
          <ChevronsUpDown className={size === "xs" ? "h-3 w-3" : "h-3.5 w-3.5"} />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>

      <SelectPrimitive.Portal>
        <SelectPrimitive.Positioner
          side="bottom"
          align={align}
          sideOffset={5}
          alignItemWithTrigger={false}
          className="isolate z-50 outline-none"
        >
          <SelectPrimitive.Popup
            data-slot="app-select-content"
            className={cn(
              "z-50 max-h-[min(var(--available-height),280px)] min-w-[max(var(--anchor-width),168px)] origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-[var(--shadow-overlay)] duration-120 outline-none data-[side=bottom]:slide-in-from-top-1.5 data-[side=top]:slide-in-from-bottom-1.5 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
              contentClassName,
            )}
          >
            <SelectPrimitive.List className="space-y-0.5">
              {options.map((opt) => {
                const OptionIcon = opt.icon;
                const itemValue = toInternalValue(opt.value) as string;
                return (
                  <SelectPrimitive.Item
                    key={itemValue}
                    value={itemValue}
                    disabled={opt.disabled}
                    label={opt.label}
                    className="group/item relative flex cursor-default items-center justify-between gap-2.5 rounded-md px-2 py-1.5 text-[13px] outline-hidden select-none transition-colors data-highlighted:bg-accent data-highlighted:text-accent-foreground data-selected:font-medium data-disabled:pointer-events-none data-disabled:opacity-45"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {opt.dotColor ? (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: opt.dotColor }}
                          aria-hidden="true"
                        />
                      ) : opt.avatarText ? (
                        <span
                          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border bg-secondary font-mono text-[9px] font-semibold text-secondary-foreground"
                          aria-hidden="true"
                        >
                          {opt.avatarText}
                        </span>
                      ) : OptionIcon ? (
                        <OptionIcon
                          className={cn(
                            "h-3.5 w-3.5 shrink-0 text-muted-foreground",
                            opt.iconClassName,
                          )}
                          aria-hidden="true"
                        />
                      ) : null}
                      <span className="min-w-0">
                        <SelectPrimitive.ItemText className="block truncate">
                          {opt.label}
                        </SelectPrimitive.ItemText>
                        {opt.description ? (
                          <span className="block truncate text-[11px] font-normal text-muted-foreground">
                            {opt.description}
                          </span>
                        ) : null}
                      </span>
                    </span>

                    <SelectPrimitive.ItemIndicator className="shrink-0 text-brand">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </SelectPrimitive.ItemIndicator>
                  </SelectPrimitive.Item>
                );
              })}
            </SelectPrimitive.List>
          </SelectPrimitive.Popup>
        </SelectPrimitive.Positioner>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
