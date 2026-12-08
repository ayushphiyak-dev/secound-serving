import { BoardFilters, CategoryFilters } from "./BoardFilters";
import { BoardContent } from "./BoardContent";
import type { WorkspaceProps } from "../types";

const pageLabels = {
  board: "Rescue board",
  pickups: "My activity",
  impact: "Community impact",
} as const;

/** Composes board title, filters, and the async result state. */
export function Workspace(props: WorkspaceProps) {
  const { page, board, area, category, onArea, onCategory } = props;
  return (
    <section id="workspace" aria-labelledby="page-title">
      <div className="section-head">
        <div>
          <h2 id="page-title">{pageLabels[page]}</h2>
          <p id="section-description">{props.description}</p>
        </div>
        <BoardFilters
          board={board}
          area={area}
          onArea={onArea}
          hidden={page !== "board" || !board}
        />
      </div>
      <CategoryFilters
        categories={board?.categories ?? []}
        category={category}
        onCategory={onCategory}
        hidden={page !== "board" || !board}
      />
      <div id="content" aria-busy={props.loading}>
        <BoardContent {...props} />
      </div>
    </section>
  );
}
