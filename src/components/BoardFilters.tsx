import type { Area } from "../types";
import type { BoardFiltersProps, CategoryFiltersProps } from "../types";

/** Renders category chips and the neighbourhood selector. */
export function BoardFilters({
  board,
  area,
  onArea,
  hidden,
}: BoardFiltersProps) {
  return (
    <label id="area-label" className="area-label" hidden={hidden}>
      <span className="sr">Filter by neighbourhood</span>
      <span aria-hidden="true">◎</span>
      <select
        id="area"
        aria-label="Filter by neighbourhood"
        value={area}
        onChange={(event) => onArea(areaValue(event.target.value, board?.areas ?? []))}
      >
        <option value="">All neighbourhoods</option>
        {(board?.areas ?? []).map((value) => (
          <option key={value} value={value}>{value}</option>
        ))}
      </select>
    </label>
  );
}

/** Renders category chips outside the board heading, matching the original layout. */
export function CategoryFilters({
  categories,
  category,
  hidden,
  onCategory,
}: CategoryFiltersProps) {
  return (
    <div id="filters" className="filters" role="group" aria-label="Food category" hidden={hidden}>
      {["" as const, ...categories].map((value) => (
        <button
          key={value || "all"}
          type="button"
          className="chip"
          aria-pressed={category === value}
          data-filter={value}
          onClick={() => onCategory(value)}
        >
          {value || "All food"}
        </button>
      ))}
    </div>
  );
}

function areaValue(value: string, areas: readonly Area[]): Area | "" {
  return areas.find((area) => area === value) ?? "";
}
