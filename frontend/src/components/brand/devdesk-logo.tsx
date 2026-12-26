import { cn } from "@/lib/utils";

interface DevDeskLogoProps {
  className?: string;
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
}

const SIZE_MAP = {
  sm: "h-5 w-5 rounded-[5px]",
  md: "h-6 w-6 rounded-md",
  lg: "h-8 w-8 rounded-lg",
} as const;

const ICON_SIZE_MAP = {
  sm: 12,
  md: 14,
  lg: 18,
} as const;

export function DevDeskLogo({
  className,
  size = "md",
  showWordmark = false,
}: DevDeskLogoProps) {
  const iconSize = ICON_SIZE_MAP[size];

  const mark = (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center bg-brand text-white shadow-xs",
        SIZE_MAP[size],
        className,
      )}
      aria-hidden="true"
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 16 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Minimalist stacked command-bar + angle bracket emblem */}
        <path
          d="M2.5 4.25H9.5C11.5711 4.25 13.25 5.92893 13.25 8C13.25 10.0711 11.5711 11.75 9.5 11.75H2.5V4.25Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M6.25 4.25V11.75"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="9.75" cy="8" r="1.15" fill="currentColor" />
      </svg>
    </span>
  );

  if (!showWordmark) {
    return mark;
  }

  return (
    <span className="inline-flex items-center gap-2">
      {mark}
      <span
        className={cn(
          "font-heading font-semibold tracking-[-0.025em] text-foreground",
          size === "lg" ? "text-lg" : "text-[14px]",
        )}
      >
        DevDesk
      </span>
    </span>
  );
}
