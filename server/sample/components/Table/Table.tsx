import { useId, useMemo, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowDown, ArrowUpDown, MoreHorizontal, SearchX } from "lucide-react";
import { Checkbox } from "@ds/Checkbox/Checkbox";
import { Menu, type MenuSection } from "@ds/Menu/Menu";
import { motionTokens } from "@tokens";
import "./Table.css";

export type SortDirection = "ascending" | "descending";
export type TableSort = { column: string; direction: SortDirection };

export type TableColumn<T> = {
  id: string;
  label: string;
  cell: (row: T) => ReactNode;
  /** What the column sorts by: a number, a date as an ISO string, or text. */
  sortValue?: (row: T) => string | number;
  /** Numbers and money align to the end. */
  align?: "start" | "end";
  sortable?: boolean;
  /** The one column that takes the remaining width and truncates. */
  primary?: boolean;
  /** Supporting data, such as an order number or a date: smaller and muted. Hidden when the table is narrow. */
  meta?: boolean;
  /** Hide the column when the table is narrower than this. */
  hideBelow?: "sm" | "md";
};

export type Props<T extends { id: string }> = {
  /** What the rows are, such as Orders. Names the table for screen readers. */
  label: string;
  columns: TableColumn<T>[];
  rows: T[];
  /** Short name of a row, used in "Select …" and "Actions for …". */
  rowLabel: (row: T) => string;
  /** Controlled sort. Leave it out and the table keeps its own. */
  sort?: TableSort | null;
  /** The sort the table starts with when it keeps its own. */
  defaultSort?: TableSort | null;
  onSortChange?: (sort: TableSort) => void;
  /** Rows arrive already sorted, for example by the server: the table shows them as given. */
  manualSort?: boolean;
  selectable?: boolean;
  /** Controlled selection. Leave it out and the table keeps its own. */
  selectedIds?: string[];
  /** The rows selected at first when the table keeps its own selection. */
  defaultSelectedIds?: string[];
  onSelectedIdsChange?: (ids: string[]) => void;
  rowActions?: (row: T) => MenuSection[];
  onRowAction?: (rowId: string, actionId: string) => void;
  loading?: boolean;
  emptyMessage?: string;
  density?: "comfortable" | "compact";
};

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function Table<T extends { id: string }>({
  label,
  columns,
  rows,
  rowLabel,
  sort,
  defaultSort = null,
  onSortChange,
  manualSort = false,
  selectable = true,
  selectedIds,
  defaultSelectedIds = [],
  onSelectedIdsChange,
  rowActions,
  onRowAction,
  loading = false,
  emptyMessage = "Nothing to show yet.",
  density = "comfortable",
}: Props<T>) {
  const reduce = useReducedMotion();
  const captionId = useId();

  const [innerSort, setInnerSort] = useState<TableSort | null>(defaultSort);
  const [innerSelected, setInnerSelected] = useState<string[]>(defaultSelectedIds);
  const currentSort = sort !== undefined ? sort : innerSort;
  const currentSelected = selectedIds ?? innerSelected;

  const setSort = (next: TableSort) => {
    if (sort === undefined) setInnerSort(next);
    onSortChange?.(next);
  };
  const setSelected = (next: string[]) => {
    if (selectedIds === undefined) setInnerSelected(next);
    onSelectedIdsChange?.(next);
  };

  const shown = useMemo(() => {
    if (manualSort || !currentSort) return rows;
    const col = columns.find((c) => c.id === currentSort.column);
    const value = col?.sortValue;
    if (!value) return rows;
    const factor = currentSort.direction === "ascending" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = value(a);
      const y = value(b);
      const diff = typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y));
      return diff * factor;
    });
  }, [rows, columns, currentSort, manualSort]);

  const selected = new Set(currentSelected);
  const allIds = rows.map((r) => r.id);
  const count = allIds.filter((id) => selected.has(id)).length;
  const all = rows.length > 0 && count === rows.length;
  const some = count > 0 && !all;
  const hasActions = !!rowActions;
  const span = columns.length + (selectable ? 1 : 0) + (hasActions ? 1 : 0);

  const toggleAll = (on: boolean) => setSelected(on ? allIds : []);
  const toggleRow = (id: string, on: boolean) => {
    const rest = currentSelected.filter((x) => x !== id);
    setSelected(on ? [...rest, id] : rest);
  };
  const nextSort = (column: string): TableSort =>
    currentSort?.column === column && currentSort.direction === "ascending"
      ? { column, direction: "descending" }
      : { column, direction: "ascending" };

  const skeletonRows = Math.min(Math.max(rows.length, 4), 6);

  return (
    <div className="ds-table" data-part="root" data-density={density} aria-busy={loading || undefined}>
      <table className="ds-table__table">
        <caption id={captionId} className="ds-table__sr">
          {label}
          {selectable && count > 0 ? `, ${count} selected` : ""}
        </caption>
        <thead data-part="header">
          <tr className="ds-table__head-row">
            {selectable && (
              <th scope="col" className="ds-table__th ds-table__th--check" data-part="select-all">
                <span className="ds-table__check">
                  <Checkbox
                    label={`Select all ${label.toLowerCase()}`}
                    checked={all}
                    indeterminate={some}
                    disabled={loading || rows.length === 0}
                    onCheckedChange={toggleAll}
                  />
                </span>
              </th>
            )}
            {columns.map((col) => {
              const active = currentSort?.column === col.id;
              const dir = active ? currentSort!.direction : undefined;
              const content = col.sortable ? (
                <button
                  type="button"
                  className="ds-table__sort"
                  data-part="sort"
                  data-active={active || undefined}
                  disabled={loading || undefined}
                  onClick={() => setSort(nextSort(col.id))}
                >
                  <span className="ds-table__sort-label">{col.label}</span>
                  <span className="ds-table__sort-icon" aria-hidden="true">
                    {active ? (
                      <motion.span
                        className="ds-table__sort-arrow"
                        initial={false}
                        animate={{ rotate: dir === "ascending" ? 180 : 0 }}
                        transition={{
                          duration: reduce ? 0 : motionTokens.duration.move,
                          ease: motionTokens.easing.move,
                        }}
                      >
                        <ArrowDown />
                      </motion.span>
                    ) : (
                      <ArrowUpDown />
                    )}
                  </span>
                </button>
              ) : (
                <span className="ds-table__th-label">{col.label}</span>
              );
              return (
                <th
                  key={col.id}
                  scope="col"
                  className="ds-table__th"
                  data-align={col.align ?? "start"}
                  data-hide={col.hideBelow}
                  data-primary={col.primary || undefined}
                  data-meta={col.meta || undefined}
                  aria-sort={col.sortable ? dir ?? "none" : undefined}
                >
                  {col.primary ? <div className="ds-table__th-fit">{content}</div> : content}
                </th>
              );
            })}
            {hasActions && (
              <th scope="col" className="ds-table__th ds-table__th--action">
                <span className="ds-table__sr">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody data-part="body">
          {loading ? (
            Array.from({ length: skeletonRows }, (_, i) => (
              <tr key={`skeleton-${i}`} className="ds-table__row" data-part="skeleton-row" aria-hidden="true">
                {selectable && (
                  <td className="ds-table__td ds-table__td--check">
                    <span className="ds-table__skeleton" data-shape="mark" />
                  </td>
                )}
                {columns.map((col) => (
                  <td
                    key={col.id}
                    className="ds-table__td"
                    data-align={col.align ?? "start"}
                    data-hide={col.hideBelow}
                    data-primary={col.primary || undefined}
                    data-meta={col.meta || undefined}
                  >
                    <span className="ds-table__skeleton" />
                  </td>
                ))}
                {hasActions && (
                  <td className="ds-table__td ds-table__td--action">
                    <span className="ds-table__skeleton" data-shape="mark" />
                  </td>
                )}
              </tr>
            ))
          ) : shown.length === 0 ? (
            <tr>
              <td colSpan={span} className="ds-table__empty" data-part="empty">
                <span className="ds-table__empty-inner">
                  <SearchX className="ds-table__empty-icon" aria-hidden="true" />
                  <span>{emptyMessage}</span>
                </span>
              </td>
            </tr>
          ) : (
            shown.map((row) => {
              const isSel = selected.has(row.id);
              const name = rowLabel(row);
              return (
                <motion.tr
                  key={row.id}
                  layout={reduce ? false : "position"}
                  transition={{ layout: { duration: motionTokens.duration.slow, ease: motionTokens.easing.emphasized } }}
                  className="ds-table__row"
                  data-part="row"
                  data-selected={isSel || undefined}
                >
                  {selectable && (
                    <td className="ds-table__td ds-table__td--check" data-part="row-select">
                      <span className="ds-table__check">
                        <Checkbox label={`Select ${name}`} checked={isSel} onCheckedChange={(on) => toggleRow(row.id, on)} />
                      </span>
                    </td>
                  )}
                  {columns.map((col) => (
                    <td
                      key={col.id}
                      className="ds-table__td"
                      data-part={`cell-${col.id}`}
                      data-align={col.align ?? "start"}
                      data-hide={col.hideBelow}
                      data-primary={col.primary || undefined}
                      data-meta={col.meta || undefined}
                    >
                      <div className="ds-table__cell">{col.cell(row)}</div>
                    </td>
                  ))}
                  {hasActions && (
                    <td className="ds-table__td ds-table__td--action" data-part="row-actions">
                      <span className="ds-table__reveal">
                        <Menu
                          triggerLabel={`Actions for ${name}`}
                          triggerIcon={MoreHorizontal}
                          iconOnlyTrigger
                          align="end"
                          sections={rowActions!(row)}
                          onAction={(id) => onRowAction?.(row.id, id)}
                        />
                      </span>
                    </td>
                  )}
                </motion.tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
