import { RefreshCw, Sparkles, SquarePen } from "lucide-react";
import { createFeedToolbarActions } from "./feedToolbarActions.js";

const icons = {
  "for-you": Sparkles,
  refresh: RefreshCw,
  "create-post": SquarePen,
};

export default function FeedToolbar({ onRefresh, onCreatePost }) {
  const actions = createFeedToolbarActions({ onRefresh, onCreatePost });

  return (
    <div role="toolbar" aria-label="Feed actions" className="rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
      <div className="grid grid-cols-3 gap-1.5">
        {actions.map((action) => {
          const Icon = icons[action.id];
          return (
            <button
              key={action.id}
              type="button"
              onClick={action.onActivate}
              aria-label={action.label}
              aria-pressed={action.selected}
              title={action.label}
              className={`flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition sm:gap-2 sm:px-3 sm:text-sm ${
                action.selected
                  ? "bg-blue-700 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon aria-hidden="true" size={18} className="shrink-0" />
              <span className="truncate sm:hidden">{action.shortLabel}</span>
              <span className="hidden truncate sm:inline">{action.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
