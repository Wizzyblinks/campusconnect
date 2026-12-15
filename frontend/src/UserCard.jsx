import { ChevronRight, ShieldCheck } from "lucide-react";

const getInitials = (name) =>
  String(name || "Student")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "ST";

export default function UserCard({
  user = {},
  variant = "default",
  onOpen,
  actionLabel = "View profile",
  children,
}) {
  const name = user.name || "Student";
  const identity = (
    <>
      {user.avatar ? (
        <img
          src={user.avatar}
          alt=""
          className={`${variant === "identity" ? "h-16 w-16 rounded-2xl" : "h-12 w-12 rounded-full"} shrink-0 bg-slate-100 object-cover`}
        />
      ) : (
        <span
          className={`${variant === "identity" ? "h-16 w-16 rounded-2xl text-lg" : "h-12 w-12 rounded-full text-sm"} flex shrink-0 items-center justify-center bg-blue-50 font-extrabold text-blue-700`}
          aria-hidden="true"
        >
          {getInitials(name)}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1">
          <span className="truncate font-bold text-slate-950">{name}</span>
          {user.isVerifiedStudent && (
            <ShieldCheck size={15} className="shrink-0 text-blue-600" aria-label="Verified student" />
          )}
        </span>
        {user.username && <span className="block truncate text-xs text-slate-500">@{user.username}</span>}
        {(user.institution || user.campus) && (
          <span className="mt-0.5 block truncate text-xs text-slate-500">
            {[user.institution?.name || user.institution, user.campus?.name || user.campus].filter(Boolean).join(" · ")}
          </span>
        )}
      </span>
    </>
  );

  if (variant === "identity") {
    const identityContent = (
      <div className="flex min-w-0 items-center gap-4">
        {identity}
        {(user.department || user.level) && (
          <span className="hidden text-right text-xs text-slate-500 sm:block">
            {[user.department, user.level].filter(Boolean).join(" · ")}
          </span>
        )}
      </div>
    );
    return onOpen ? (
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${name}'s profile`}
        className="w-full min-w-0 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700"
      >
        {identityContent}
      </button>
    ) : identityContent;
  }

  if (variant === "compact") {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full min-w-0 items-center gap-3 rounded-xl p-2 text-left transition hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700"
      >
        {identity}
        <ChevronRight size={17} className="shrink-0 text-slate-400" aria-hidden="true" />
      </button>
    );
  }

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-200 hover:shadow-md">
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          aria-label={`Open ${name}'s profile`}
          className="flex w-full min-w-0 items-center gap-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700"
        >
          {identity}
        </button>
      ) : (
        <div className="flex min-w-0 items-center gap-3">{identity}</div>
      )}
      {(user.department || user.level) && (
        <p className="mt-3 text-xs text-slate-500">
          {[user.department, user.level].filter(Boolean).join(" · ")}
        </p>
      )}
      {user.bio && <p className="mt-3 line-clamp-3 text-sm leading-6 text-slate-600">{user.bio}</p>}
      {children}
      {onOpen && (
        <button
          type="button"
          onClick={onOpen}
          className="mt-4 min-h-10 w-full rounded-xl border border-blue-200 px-3 py-2 text-sm font-bold text-blue-700 transition hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700"
        >
          {actionLabel}
        </button>
      )}
    </article>
  );
}
