import { useCallback, useEffect, useRef, useState } from "react";
import { BellRing, Eye, RefreshCw, Send } from "lucide-react";
import { apiRequest } from "./services/api.js";

const initialForm = {
  title: "",
  message: "",
  category: "General Announcement",
  audienceType: "all_users",
  institution: "",
  campus: "",
  sendEmail: false,
};

const fallbackCategories = [
  "General Announcement",
  "Platform Update",
  "Maintenance",
  "Security Alert",
  "Marketplace",
  "Study Centre",
  "Campus News",
];

const audienceLabels = {
  all_users: "All users",
  students: "Students only",
  verified_students: "Verified students",
  institution: "Users from an institution",
  campus: "Users from a campus",
};

const statusLabel = (value) =>
  String(value || "unknown")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const dateLabel = (value) =>
  value ? new Date(value).toLocaleString() : "Not available";

const makeIdempotencyKey = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
};

function AdminBroadcasts() {
  const [form, setForm] = useState(initialForm);
  const [institutions, setInstitutions] = useState([]);
  const [categories, setCategories] = useState(fallbackCategories);
  const [history, setHistory] = useState([]);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPagination, setHistoryPagination] = useState(null);
  const [audienceCount, setAudienceCount] = useState(null);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [countLoading, setCountLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const requestIdentity = useRef(null);

  const loadHistory = useCallback(async (page = historyPage) => {
    setLoadingHistory(true);
    try {
      const data = await apiRequest(`/api/admin/broadcasts?page=${page}&limit=20`);
      setHistory(data.broadcasts || []);
      setHistoryPagination(data.pagination || null);
    } catch (requestError) {
      setError(requestError.message || "Could not load broadcast history.");
    } finally {
      setLoadingHistory(false);
    }
  }, [historyPage]);

  useEffect(() => {
    let active = true;
    async function loadOptions() {
      setLoadingOptions(true);
      setError("");
      try {
        const data = await apiRequest("/api/admin/broadcasts/options");
        if (!active) return;
        setInstitutions(data.institutions || []);
        if (Array.isArray(data.categories) && data.categories.length) {
          setCategories(data.categories);
        }
      } catch (requestError) {
        if (active) setError(requestError.message || "Could not load broadcast options.");
      } finally {
        if (active) setLoadingOptions(false);
      }
    }
    loadOptions();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    loadHistory(historyPage);
  }, [historyPage, loadHistory]);

  useEffect(() => {
    if (
      (form.audienceType === "institution" || form.audienceType === "campus") &&
      !form.institution
    ) {
      setAudienceCount(null);
      setCountLoading(false);
      return undefined;
    }
    if (form.audienceType === "campus" && !form.campus) {
      setAudienceCount(null);
      setCountLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setCountLoading(true);
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ type: form.audienceType });
        if (form.institution) params.set("institution", form.institution);
        if (form.campus) params.set("campus", form.campus);
        const data = await apiRequest(
          `/api/admin/broadcasts/audience-count?${params}`,
          { signal: controller.signal },
        );
        setAudienceCount(Number(data.recipientCount) || 0);
      } catch (requestError) {
        if (!controller.signal.aborted) {
          setAudienceCount(null);
          setError(requestError.message || "Could not count the selected audience.");
        }
      } finally {
        if (!controller.signal.aborted) setCountLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [form.audienceType, form.institution, form.campus]);

  const selectedInstitution = institutions.find(
    (institution) => String(institution._id) === form.institution,
  );
  const audience = {
    type: form.audienceType,
    ...(form.audienceType === "institution" || form.audienceType === "campus"
      ? { institution: form.institution }
      : {}),
    ...(form.audienceType === "campus" ? { campus: form.campus } : {}),
  };
  const currentAudienceLabel = form.audienceType === "campus"
    ? `${selectedInstitution?.name || "Institution"} · ${selectedInstitution?.campuses?.find((campus) => String(campus._id) === form.campus)?.name || "Campus"}`
    : form.audienceType === "institution"
      ? selectedInstitution?.name || "Selected institution"
      : audienceLabels[form.audienceType];

  function updateForm(field, value) {
    setForm((current) => ({
      ...current,
      [field]: value,
      ...(field === "audienceType" ? { institution: "", campus: "" } : {}),
      ...(field === "institution" ? { campus: "" } : {}),
    }));
    setError("");
    setNotice("");
  }

  async function sendBroadcast(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (audienceCount === null || countLoading) {
      setError("Wait for the audience count to finish loading before sending.");
      return;
    }
    if (!audienceCount) {
      setError("There are no users in the selected audience.");
      return;
    }
    const confirmed = window.confirm(
      `Send "${form.title.trim()}" to ${audienceCount.toLocaleString()} users (${currentAudienceLabel})?`,
    );
    if (!confirmed) return;

    const payload = {
      title: form.title,
      message: form.message,
      category: form.category,
      audience,
      sendEmail: form.sendEmail,
    };
    const fingerprint = JSON.stringify(payload);
    if (!requestIdentity.current || requestIdentity.current.fingerprint !== fingerprint) {
      requestIdentity.current = {
        fingerprint,
        key: makeIdempotencyKey(),
      };
    }

    setSending(true);
    try {
      const data = await apiRequest("/api/admin/broadcasts", {
        method: "POST",
        headers: { "Idempotency-Key": requestIdentity.current.key },
        body: JSON.stringify(payload),
      });
      if (data.broadcast?.deliveryStatus === "delivered") {
        setNotice(
          data.broadcast.emailRequested
            ? "The in-app notification is saved. Email delivery is queued and will update in history."
            : "The broadcast was delivered to the selected audience.",
        );
        setForm(initialForm);
        requestIdentity.current = null;
        setHistoryPage(1);
        await loadHistory(1);
      } else {
        setNotice(data.message || "The broadcast is still being processed.");
      }
    } catch (requestError) {
      setError(requestError.message || "Could not send this broadcast. Retry without changing the content.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]">
        <form onSubmit={sendBroadcast} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="rounded-xl bg-blue-50 p-3 text-blue-700"><BellRing size={20} /></span>
            <div>
              <h4 className="text-lg font-extrabold">Compose broadcast</h4>
              <p className="mt-1 text-sm text-slate-500">Send an in-app notification to the selected Campus Connect audience.</p>
            </div>
          </div>

          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          {notice && <p role="status" className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</p>}

          <label className="block text-sm font-semibold">
            Notification title
            <input
              value={form.title}
              onChange={(event) => updateForm("title", event.target.value)}
              maxLength={120}
              required
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              placeholder="A clear, concise title"
            />
            <span className="mt-1 block text-right text-xs font-normal text-slate-500">{form.title.length}/120</span>
          </label>

          <label className="block text-sm font-semibold">
            Message
            <textarea
              value={form.message}
              onChange={(event) => updateForm("message", event.target.value)}
              maxLength={2000}
              required
              rows={6}
              className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 px-3 py-2.5 font-normal outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              placeholder="Write the announcement for your audience."
            />
            <span className="mt-1 block text-right text-xs font-normal text-slate-500">{form.message.length}/2000</span>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold">
              Category
              <select value={form.category} onChange={(event) => updateForm("category", event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                {categories.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Audience
              <select value={form.audienceType} onChange={(event) => updateForm("audienceType", event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                {Object.entries(audienceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>

          {(form.audienceType === "institution" || form.audienceType === "campus") && (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-semibold">
                Institution
                <select
                  value={form.institution}
                  onChange={(event) => updateForm("institution", event.target.value)}
                  disabled={loadingOptions}
                  required
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 disabled:bg-slate-50"
                >
                  <option value="">Select an institution</option>
                  {institutions.map((institution) => <option key={institution._id} value={institution._id}>{institution.name}</option>)}
                </select>
              </label>
              {form.audienceType === "campus" && (
                <label className="block text-sm font-semibold">
                  Campus
                  <select
                    value={form.campus}
                    onChange={(event) => updateForm("campus", event.target.value)}
                    disabled={!selectedInstitution}
                    required
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 disabled:bg-slate-50"
                  >
                    <option value="">Select a campus</option>
                    {selectedInstitution?.campuses?.map((campus) => <option key={campus._id} value={campus._id}>{campus.name}</option>)}
                  </select>
                </label>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3">
            <p className="text-sm text-slate-600">
              Intended recipients: <strong className="text-slate-900">{countLoading ? "Counting…" : audienceCount === null ? "Choose an audience" : audienceCount.toLocaleString()}</strong>
            </p>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700">
              <input type="checkbox" checked={form.sendEmail} onChange={(event) => updateForm("sendEmail", event.target.checked)} className="h-4 w-4 accent-blue-700" />
              Also send this announcement by email.
            </label>
          </div>

          <button
            type="submit"
            disabled={sending || !form.title.trim() || !form.message.trim() || audienceCount === null || countLoading || audienceCount === 0 || (form.audienceType === "institution" && !form.institution) || (form.audienceType === "campus" && (!form.institution || !form.campus))}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send size={16} /> {sending ? "Sending…" : "Review and send"}
          </button>
        </form>

        <aside aria-label="Notification preview" className="self-start rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Eye size={18} className="text-blue-700" />
            <h4 className="font-extrabold">Preview</h4>
          </div>
          <article className="mt-4 rounded-2xl border border-blue-100 bg-blue-50/60 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-blue-700">{form.category}</p>
            <h5 className="mt-2 break-words text-base font-extrabold text-slate-900">{form.title.trim() || "Notification title"}</h5>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{form.message.trim() || "Your announcement message will appear here."}</p>
            <p className="mt-4 border-t border-blue-100 pt-3 text-xs font-semibold text-slate-500">{currentAudienceLabel || "Selected audience"}</p>
          </article>
          {form.sendEmail && <p className="mt-3 text-xs leading-5 text-slate-500">Email is queued separately. A delivery issue will not remove in-app notifications.</p>}
        </aside>
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-lg font-extrabold">Broadcast history</h4>
            <p className="mt-1 text-sm text-slate-500">Delivery and email status are updated as recipients are processed.</p>
          </div>
          <button type="button" onClick={() => loadHistory(historyPage)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold hover:bg-slate-50">
            <RefreshCw size={15} /> Refresh
          </button>
        </div>

        {loadingHistory ? <p className="py-8 text-center text-sm text-slate-500">Loading broadcast history…</p> : history.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">No broadcasts have been sent yet.</p>
        ) : (
          <div className="space-y-3">
            {history.map((item) => {
              const institutionName = institutions.find((institution) => String(institution._id) === String(item.audience?.institution))?.name;
              const campusName = institutions
                .flatMap((institution) => institution.campuses || [])
                .find((campus) => String(campus._id) === String(item.audience?.campus))?.name;
              const historyAudience = item.audience?.type === "campus"
                ? `${institutionName || "Institution"} · ${campusName || "Campus"}`
                : item.audience?.type === "institution"
                  ? institutionName || "Selected institution"
                  : audienceLabels[item.audience?.type] || statusLabel(item.audience?.type);
              return (
                <article key={item._id} className="rounded-xl border border-slate-100 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h5 className="break-words font-bold text-slate-900">{item.title}</h5>
                      <p className="mt-1 line-clamp-2 whitespace-pre-wrap break-words text-sm text-slate-600">{item.message}</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">{item.category}</span>
                  </div>
                  <div className="mt-3 grid gap-2 text-xs text-slate-500 sm:grid-cols-2 xl:grid-cols-4">
                    <p>Audience: <strong className="text-slate-700">{historyAudience}</strong></p>
                    <p>Sent by: <strong className="text-slate-700">{item.createdBy?.name || "Administrator"}</strong></p>
                    <p>{item.deliveredRecipientCount}/{item.recipientCount} in-app · {statusLabel(item.deliveryStatus)}</p>
                    <p>{dateLabel(item.createdAt)}</p>
                    {item.emailRequested && (
                      <p className="sm:col-span-2 xl:col-span-4">
                        Email: {statusLabel(item.emailStatus)} · {item.emailSentCount}/{item.emailRecipientCount} sent · {item.emailFailedCount} failed
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {historyPagination?.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 pt-4 text-sm">
            <span className="text-slate-500">Page {historyPagination.page} of {historyPagination.totalPages}</span>
            <div className="flex gap-2">
              <button type="button" disabled={historyPage <= 1} onClick={() => setHistoryPage((page) => page - 1)} className="rounded-lg border border-slate-200 px-3 py-2 font-semibold disabled:opacity-40">Previous</button>
              <button type="button" disabled={historyPage >= historyPagination.totalPages} onClick={() => setHistoryPage((page) => page + 1)} className="rounded-lg border border-slate-200 px-3 py-2 font-semibold disabled:opacity-40">Next</button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export default AdminBroadcasts;
