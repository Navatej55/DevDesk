"use client";

import { Check, ChevronDown } from "lucide-react";

import { ISSUE_STATUS_OPTIONS } from "@/components/issues/issue-constants";
import { StatusBadge } from "@/components/issues/status-badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { IssueStatus } from "@/types/api";

interface InlineStatusSelectProps {
  status: IssueStatus;
  issueKey: string;
  disabled?: boolean;
  onChange: (nextStatus: IssueStatus) => void;
}

export function InlineStatusSelect({
  status,
  issueKey,
  disabled = false,
  onChange,
}: InlineStatusSelectProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label={`Change status for ${issueKey}`}
        render={
          <button
            type="button"
            disabled={disabled}
            className={cn(
              "inline-flex items-center gap-1 rounded-full transition-opacity focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:opacity-85",
            )}
          />
        }
      >
        <StatusBadge
          status={status}
          className="min-w-[114px] justify-between pr-1.5"
        >
          <ChevronDown className="h-3 w-3 shrink-0 opacity-60" aria-hidden="true" />
        </StatusBadge>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start" className="w-40">
        {ISSUE_STATUS_OPTIONS.map((opt) => {
          const isSelected = opt.value === status;
          return (
            <DropdownMenuItem
              key={opt.value}
              onClick={() => {
                if (!isSelected) {
                  onChange(opt.value);
                }
              }}
              className="flex items-center justify-between"
            >
              <StatusBadge status={opt.value} />
              {isSelected ? <Check className="h-3.5 w-3.5 text-primary" /> : null}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
