import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Circle, Inbox } from "lucide-react";
import { describe, expect, it, vi } from "vitest";

import { DevDeskLogo } from "@/components/brand/devdesk-logo";
import { AppSelect } from "@/components/ui/app-select";
import { DataTableShell, PaginationBar } from "@/components/ui/data-table-shell";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { EmptyState, ErrorBanner } from "@/components/ui/state-blocks";

function ControlledSelect({
  initial = "",
  onChange,
}: {
  initial?: string;
  onChange: (value: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <AppSelect
      ariaLabel="Status filter"
      value={value}
      onValueChange={(next) => {
        setValue(next);
        onChange(next);
      }}
      placeholder="All statuses"
      options={[
        { value: "", label: "All statuses" },
        { value: "todo", label: "Todo", icon: Circle },
        { value: "in_progress", label: "In Progress", description: "Active work" },
        { value: "done", label: "Done", disabled: true },
      ]}
    />
  );
}

describe("Stage 1 core design system primitives", () => {
  it("supports keyboard open/navigation, empty sentinel values, and disabled items in AppSelect", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(<ControlledSelect onChange={onChange} />);

    const trigger = screen.getByRole("combobox", { name: "Status filter" });
    expect(trigger).toHaveTextContent("All statuses");

    await user.click(trigger);
    expect(
      await screen.findByRole("option", { name: /In Progress/i }),
    ).toBeInTheDocument();

    const doneOption = screen.getByRole("option", { name: "Done" });
    expect(doneOption).toHaveAttribute("aria-disabled", "true");

    await user.click(screen.getByRole("option", { name: /In Progress/i }));
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith("in_progress");
      expect(trigger).toHaveTextContent("In Progress");
    });

    // Selecting the empty-string option restores "" cleanly
    await user.click(trigger);
    await user.click(await screen.findByRole("option", { name: "All statuses" }));
    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith("");
      expect(trigger).toHaveTextContent("All statuses");
    });

    // Keyboard open with ArrowDown + Enter selection
    trigger.focus();
    await user.keyboard("{ArrowDown}");
    await screen.findByRole("option", { name: "Todo" });
    await user.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith("todo");
      expect(trigger).toHaveTextContent("Todo");
    });
  });

  it("renders SegmentedControl pressed states and switches values", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <SegmentedControl
        ariaLabel="View mode"
        value="kanban"
        onValueChange={onChange}
        options={[
          { value: "kanban", label: "Kanban", count: 4 },
          { value: "list", label: "List", count: 4 },
        ]}
      />,
    );

    expect(screen.getByRole("button", { name: /Kanban/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(screen.getByRole("button", { name: /List/i }));
    expect(onChange).toHaveBeenCalledWith("list");
  });

  it("renders DevDeskLogo, EmptyState, ErrorBanner, DataTableShell, and PaginationBar cleanly", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const onPageChange = vi.fn();

    render(
      <div>
        <DevDeskLogo showWordmark />
        <DataTableShell
          footer={
            <PaginationBar
              total={45}
              limit={20}
              offset={20}
              itemLabel="issues"
              onPageChange={onPageChange}
            />
          }
        >
          <EmptyState
            icon={Inbox}
            title="No issues yet"
            description="Create an issue to begin tracking work."
          />
        </DataTableShell>
        <ErrorBanner message="Network timeout" onRetry={onRetry} />
      </div>,
    );

    expect(screen.getByText("DevDesk")).toBeInTheDocument();
    expect(screen.getByText("No issues yet")).toBeInTheDocument();
    expect(screen.getByText(/Showing/)).toHaveTextContent(
      "Showing 21–40 of 45 issues",
    );

    await user.click(screen.getByRole("button", { name: /Previous/i }));
    expect(onPageChange).toHaveBeenCalledWith(0);

    await user.click(screen.getByRole("button", { name: /Next/i }));
    expect(onPageChange).toHaveBeenCalledWith(40);

    await user.click(screen.getByRole("button", { name: /Retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
