"use client";

import * as React from "react";
import {
  DayPicker,
  getDefaultClassNames,
  type DayButton,
  type Locale,
} from "react-day-picker";

import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const defaultClassNames = getDefaultClassNames();

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  captionLayout = "label",
  buttonVariant = "text",
  locale,
  formatters,
  components,
  ...props
}: React.ComponentProps<typeof DayPicker> & {
  buttonVariant?: React.ComponentProps<typeof Button>["variant"];
}) {
  const navigationButton = cn(
    buttonVariants({ variant: buttonVariant, size: "icon-m" }),
    "pointer-events-auto aria-disabled:pointer-events-none aria-disabled:opacity-50",
    props.navLayout !== "around" && "rtl:[&_svg]:rotate-180",
  );
  const LocalizedDayButton = React.useMemo(
    () =>
      function LocalizedDayButton(dayProps: React.ComponentProps<typeof DayButton>) {
        return <CalendarDayButton {...dayProps} locale={locale} />;
      },
    [locale],
  );

  return (
    <DayPicker
      data-slot="calendar"
      showOutsideDays={showOutsideDays}
      className={cn(
        "w-fit rounded-sm border border-neutral-400 bg-neutral-900 p-3 font-manrope text-foreground [--cell-size:--spacing(8)] sm:[--cell-size:--spacing(9)]",
        className,
      )}
      captionLayout={captionLayout}
      locale={locale}
      formatters={{
        formatMonthDropdown: (date) =>
          date.toLocaleString(locale?.code, { month: "short" }),
        ...formatters,
      }}
      classNames={{
        months: cn(defaultClassNames.months, "relative flex flex-col gap-5 md:flex-row"),
        month: cn(defaultClassNames.month, "relative flex flex-col gap-2"),
        nav: cn(
          defaultClassNames.nav,
          "pointer-events-none absolute inset-x-0 top-0 z-10 flex h-8 items-center justify-between",
        ),
        button_previous: cn(
          defaultClassNames.button_previous,
          navigationButton,
          props.navLayout === "around" && "absolute start-0 top-0",
        ),
        button_next: cn(
          defaultClassNames.button_next,
          navigationButton,
          props.navLayout === "around" && "absolute end-0 top-0",
        ),
        chevron: cn(defaultClassNames.chevron, "size-4 fill-current"),
        month_caption: cn(
          defaultClassNames.month_caption,
          "flex h-8 items-center justify-center px-8 typo-button-m",
        ),
        dropdowns: cn(defaultClassNames.dropdowns, "flex items-center gap-1"),
        dropdown_root: cn(
          defaultClassNames.dropdown_root,
          "relative rounded-sm focus-within:ring-2 focus-within:ring-primary-500",
        ),
        dropdown: cn(
          defaultClassNames.dropdown,
          "absolute inset-0 z-10 w-full cursor-pointer bg-neutral-900 text-foreground opacity-0 disabled:cursor-not-allowed",
        ),
        caption_label: cn(
          defaultClassNames.caption_label,
          "select-none",
          captionLayout !== "label" && "inline-flex items-center gap-1 rounded-sm bg-neutral-700 px-2 py-1",
        ),
        month_grid: cn(defaultClassNames.month_grid, "w-full border-separate border-spacing-x-0 border-spacing-y-1"),
        weekday: cn(defaultClassNames.weekday, "pb-1 text-center typo-label-m text-neutral-300"),
        week_number_header: cn(defaultClassNames.week_number_header, "w-(--cell-size) typo-label-m text-neutral-300"),
        week_number: cn(defaultClassNames.week_number, "w-(--cell-size) text-center typo-caption-s text-neutral-300"),
        day: cn(defaultClassNames.day, "size-(--cell-size) p-0 text-center typo-body-s tabular-nums"),
        today: cn(defaultClassNames.today, "font-bold text-primary-500"),
        outside: cn(defaultClassNames.outside, "text-neutral-300"),
        disabled: cn(defaultClassNames.disabled, "text-neutral-500"),
        hidden: cn(defaultClassNames.hidden, "invisible"),
        range_start: cn(defaultClassNames.range_start, "rounded-s-sm bg-neutral-700"),
        range_middle: cn(defaultClassNames.range_middle, "bg-neutral-700"),
        range_end: cn(defaultClassNames.range_end, "rounded-e-sm bg-neutral-700"),
        ...classNames,
      }}
      components={{ DayButton: LocalizedDayButton, ...components }}
      {...props}
    />
  );
}

function CalendarDayButton({
  className,
  day,
  modifiers,
  locale,
  ...props
}: React.ComponentProps<typeof DayButton> & { locale?: Partial<Locale> }) {
  const ref = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus();
  }, [modifiers.focused]);

  const selectedSingle =
    modifiers.selected &&
    !modifiers.range_start &&
    !modifiers.range_end &&
    !modifiers.range_middle;
  const highlighted = selectedSingle || modifiers.range_start || modifiers.range_end;

  return (
    <Button
      ref={ref}
      variant={highlighted ? "primary" : "text"}
      size="icon-m"
      data-day={day.date.toLocaleDateString(locale?.code)}
      data-selected-single={selectedSingle}
      data-range-start={modifiers.range_start}
      data-range-middle={modifiers.range_middle}
      data-range-end={modifiers.range_end}
      className={cn(
        "relative size-(--cell-size) w-full font-manrope typo-body-s tabular-nums focus-visible:z-10 focus-visible:ring-primary-500 aria-disabled:opacity-50",
        !highlighted && "hover:bg-neutral-700",
        !highlighted && modifiers.outside && "text-neutral-300",
        !highlighted && modifiers.today && "border-primary-500 text-primary-500",
        modifiers.range_middle && "rounded-none",
        className,
      )}
      {...props}
      color={highlighted ? "primary" : "base"}
    />
  );
}

export { Calendar, CalendarDayButton };
