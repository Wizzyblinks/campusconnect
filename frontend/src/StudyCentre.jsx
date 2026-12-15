import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDownToLine,
  BookOpen,
  Bookmark,
  Check,
  FileText,
  Flag,
  GraduationCap,
  LoaderCircle,
  MessageSquareText,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { apiRequest } from "./services/api.js";
import { streamStudyMessage } from "./services/studyAssistant.js";

const categories = [
  "Lecture notes",
  "Course materials",
  "Past questions",
  "Assignments",
  "Textbooks",
  "Practical guides",
  "Tutorials",
  "Presentations",
  "Other",
];

const resourceTabs = [
  { id: "browse", label: "Browse" },
  { id: "mine", label: "My uploads" },
  { id: "saved", label: "Saved" },
  { id: "recent", label: "Recent" },
];

const assistantModes = [
  ["ask", "Ask a question"],
  ["explain", "Explain a concept"],
  ["summarize", "Summarize"],
  ["notes", "Make study notes"],
  ["practice", "Practice questions"],
  ["quiz", "Create a quiz"],
  ["answer", "Solve step by step"],
  ["plan", "Study plan"],
  ["flashcards", "Flashcards"],
  ["document", "Ask about a document"],
];

const initialForm = {
  title: "",
  description: "",
  courseCode: "",
  courseTitle: "",
  faculty: "",
  department: "",
  level: "",
  semester: "",
  category: "Lecture notes",
};

const formatSize = (bytes) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return "File size unavailable";
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const formatDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString();
};

function ResourceCard({
  resource,
  user,
  onPreview,
  onDownload,
  onBookmark,
  onHelpful,
  onReport,
  onDelete,
  onProfile,
}) {
  const isOwner = String(resource.uploader?.id) === String(user?._id || user?.id);
  return (
    <article className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-200 hover:shadow-md">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
          <FileText size={21} />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 font-extrabold leading-6 text-slate-950">{resource.title}</h3>
          <p className="mt-1 truncate text-xs text-slate-500">{resource.fileName}</p>
        </div>
        {resource.isHidden && (
          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-800">Hidden</span>
        )}
      </div>
      {resource.description && <p className="mt-3 line-clamp-3 text-sm leading-6 text-slate-600">{resource.description}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800">{resource.category}</span>
        {resource.courseCode && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{resource.courseCode}</span>}
        {resource.level && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{resource.level}</span>}
      </div>
      <div className="mt-4 space-y-1 text-xs text-slate-500">
        <p>{resource.uploader?._id || resource.uploader?.id ? (
          <button type="button" onClick={() => onProfile?.(resource.uploader)} className="hover:text-blue-700 hover:underline">
            {resource.uploader.name}
          </button>
        ) : resource.uploader?.name || "Campus Connect student"} · {formatDate(resource.createdAt)}</p>
        <p>{formatSize(resource.fileSize)} · {resource.views || 0} views · {resource.downloads || 0} downloads</p>
      </div>
      <div className="mt-auto flex flex-wrap gap-2 pt-5">
        <button type="button" disabled={resource.isHidden} onClick={() => onPreview(resource)} className="min-h-10 flex-1 rounded-xl bg-slate-950 px-3 py-2 text-sm font-bold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-40">
          Preview
        </button>
        <button type="button" disabled={resource.isHidden} onClick={() => onDownload(resource)} aria-label={`Prepare download for ${resource.title}`} className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40">
          <ArrowDownToLine size={16} /> Download
        </button>
        <button type="button" disabled={resource.isHidden} onClick={() => onBookmark(resource)} aria-pressed={resource.isBookmarked} aria-label={resource.isBookmarked ? "Remove saved resource" : "Save resource"} className={`flex min-h-10 items-center justify-center rounded-xl border px-3 py-2 ${resource.isBookmarked ? "border-blue-200 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
          <Bookmark size={16} fill={resource.isBookmarked ? "currentColor" : "none"} />
        </button>
        {!isOwner && !resource.isHidden && (
          <button type="button" onClick={() => onHelpful(resource)} aria-pressed={resource.isHelpful} aria-label={resource.isHelpful ? "Remove helpful vote" : "Mark resource helpful"} className={`min-h-10 rounded-xl border px-3 py-2 text-xs font-semibold ${resource.isHelpful ? "border-blue-200 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
            Helpful {resource.helpfulCount || 0}
          </button>
        )}
        {!isOwner && !resource.isHidden && (
          <button type="button" onClick={() => onReport(resource)} aria-label={`Report ${resource.title}`} className="flex min-h-10 items-center justify-center rounded-xl border border-slate-200 px-3 py-2 text-slate-500 hover:bg-slate-50">
            <Flag size={16} />
          </button>
        )}
        {isOwner && (
          <button type="button" onClick={() => onDelete(resource)} aria-label={`Delete ${resource.title}`} className="flex min-h-10 items-center justify-center rounded-xl border border-red-200 px-3 py-2 text-red-700 hover:bg-red-50">
            <Trash2 size={16} />
          </button>
        )}
      </div>
    </article>
  );
}

function Field({ label, value, onChange, maxLength, placeholder, required = false }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-slate-800">{label}</span>
      <input
        value={value}
        onChange={onChange}
        maxLength={maxLength}
        placeholder={placeholder}
        required={required}
        className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
      />
    </label>
  );
}

export default function StudyCentre({ user, onProfile }) {
  const [activeTab, setActiveTab] = useState("browse");
  const [resources, setResources] = useState([]);
  const [availableResources, setAvailableResources] = useState([]);
  const [resourceLoading, setResourceLoading] = useState(true);
  const [resourceError, setResourceError] = useState("");
  const [resourceReload, setResourceReload] = useState(0);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("recent");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadForm, setUploadForm] = useState(initialForm);
  const [uploadError, setUploadError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState("");
  const [previewResource, setPreviewResource] = useState(null);
  const [previewError, setPreviewError] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [readyDownload, setReadyDownload] = useState(null);
  const [reportResource, setReportResource] = useState(null);
  const [reportReason, setReportReason] = useState("INACCURATE");
  const [reportDetails, setReportDetails] = useState("");
  const [reportError, setReportError] = useState("");
  const [reportSaving, setReportSaving] = useState(false);
  const [reports, setReports] = useState([]);
  const [reportsError, setReportsError] = useState("");
  const [reportsLoading, setReportsLoading] = useState(false);
  const fileInput = useRef(null);
  const messagesEnd = useRef(null);
  const activeRequest = useRef(null);
  const currentConversationId = useRef("");
  const activeTabRef = useRef(activeTab);

  const [conversations, setConversations] = useState([]);
  const [conversationId, setConversationId] = useState("");
  const [messages, setMessages] = useState([]);
  const [conversationLoading, setConversationLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState("");
  const [assistantMode, setAssistantMode] = useState("ask");
  const [documentResourceId, setDocumentResourceId] = useState("");
  const [assistantError, setAssistantError] = useState("");
  currentConversationId.current = conversationId;
  activeTabRef.current = activeTab;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(queryInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  useEffect(() => {
    if (activeTab === "assistant" || activeTab === "reports") return undefined;
    let cancelled = false;
    const loadResources = async () => {
      setResourceLoading(true);
      setResourceError("");
      try {
        const pathByTab = {
          browse: "/api/study/resources",
          mine: "/api/study/resources/mine",
          saved: "/api/study/resources/saved",
          recent: "/api/study/resources/recent",
        };
        const params = new URLSearchParams();
        if (activeTab !== "recent") {
          params.set("page", String(page));
          params.set("limit", "12");
          params.set("sort", sort);
          if (query) params.set("q", query);
          if (category) params.set("category", category);
        }
        const suffix = params.size ? `?${params}` : "";
        const data = await apiRequest(`${pathByTab[activeTab]}${suffix}`);
        if (cancelled) return;
        const nextResources = Array.isArray(data.resources) ? data.resources : [];
        setResources(nextResources);
        setPagination(data.pagination || null);
      } catch (error) {
        if (!cancelled) setResourceError(error.message || "Study resources could not be loaded.");
      } finally {
        if (!cancelled) setResourceLoading(false);
      }
    };
    loadResources();
    return () => { cancelled = true; };
  }, [activeTab, page, query, category, sort, resourceReload]);

  useEffect(() => {
    if (activeTab !== "assistant") return undefined;
    let cancelled = false;
    setConversationLoading(true);
    setAssistantError("");
    Promise.all([
      apiRequest("/api/study/ai/conversations"),
      apiRequest("/api/study/resources?limit=50"),
    ]).then(async ([conversationData, resourceData]) => {
      if (cancelled) return;
      const nextConversations = conversationData.conversations || [];
      setConversations(nextConversations);
      setAvailableResources(resourceData.resources || []);
      if (!nextConversations.length) {
        const created = await apiRequest("/api/study/ai/conversations", {
          method: "POST",
          body: JSON.stringify({}),
        });
        if (!cancelled) {
          setConversationId(created.conversation.id);
          setMessages([]);
          setConversations([{ id: created.conversation.id, title: created.conversation.title, messageCount: 0 }]);
        }
      } else {
        const selected = currentConversationId.current && nextConversations.some((item) => item.id === currentConversationId.current)
          ? currentConversationId.current
          : nextConversations[0].id;
        const detail = await apiRequest(`/api/study/ai/conversations/${selected}`);
        if (!cancelled) {
          setConversationId(selected);
          setMessages(detail.conversation.messages || []);
        }
      }
    }).catch((error) => {
      if (!cancelled) setAssistantError(error.message || "The study assistant could not be loaded.");
    }).finally(() => {
      if (!cancelled) setConversationLoading(false);
    });
    return () => { cancelled = true; };
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== "reports") return undefined;
    let cancelled = false;
    setReportsLoading(true);
    setReportsError("");
    apiRequest("/api/study/admin/reports")
      .then((data) => { if (!cancelled) setReports(data.reports || []); })
      .catch((error) => { if (!cancelled) setReportsError(error.message || "Reports could not be loaded."); })
      .finally(() => { if (!cancelled) setReportsLoading(false); });
    return () => { cancelled = true; };
  }, [activeTab, resourceReload]);

  useEffect(() => {
    messagesEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  useEffect(() => () => activeRequest.current?.abort(), []);

  const visibleResources = activeTab === "recent"
    ? resources.filter((resource) => {
        const searchable = `${resource.title} ${resource.description} ${resource.courseCode} ${resource.courseTitle}`.toLowerCase();
        return (!query || searchable.includes(query.toLowerCase())) &&
          (!category || resource.category === category);
      })
    : resources;

  const closeUpload = () => {
    if (uploading) return;
    setUploadOpen(false);
    setUploadError("");
    setUploadFile(null);
    setUploadForm(initialForm);
    if (fileInput.current) fileInput.current.value = "";
  };

  const submitUpload = async (event) => {
    event.preventDefault();
    if (!uploadFile) {
      setUploadError("Choose a PDF or UTF-8 text file to upload.");
      return;
    }
    const body = new FormData();
    Object.entries(uploadForm).forEach(([key, value]) => body.append(key, value));
    body.append("file", uploadFile);
    setUploading(true);
    setUploadError("");
    try {
      await apiRequest("/api/study/resources", { method: "POST", body });
      setNotice("Your study resource is now available to students on your campus.");
      setUploadOpen(false);
      setUploadFile(null);
      setUploadForm(initialForm);
      if (fileInput.current) fileInput.current.value = "";
      setActiveTab("mine");
      setResourceReload((current) => current + 1);
    } catch (error) {
      setUploadError(error.message || "The study resource could not be uploaded.");
    } finally {
      setUploading(false);
    }
  };

  const openPreview = async (resource) => {
    setPreviewResource({ ...resource, previewUrl: "" });
    setPreviewError("");
    setPreviewLoading(true);
    try {
      const data = await apiRequest(`/api/study/resources/${resource.id}`);
      setPreviewResource(data.resource);
    } catch (error) {
      setPreviewError(error.message || "This resource could not be opened.");
    } finally {
      setPreviewLoading(false);
    }
  };

  const prepareDownload = async (resource) => {
    setNotice("");
    try {
      const data = await apiRequest(`/api/study/resources/${resource.id}/download`);
      setReadyDownload({ ...data, id: resource.id });
      setNotice(`Download ready for ${resource.fileName}. Use the link shown above the resource list.`);
    } catch (error) {
      setResourceError(error.message || "The resource could not be downloaded.");
    }
  };

  const toggleBookmark = async (resource) => {
    try {
      const data = await apiRequest(`/api/study/resources/${resource.id}/bookmark`, { method: "PATCH", body: JSON.stringify({}) });
      setResources((current) => current.map((item) => item.id === resource.id ? { ...item, isBookmarked: data.isBookmarked } : item));
      setAvailableResources((current) => current.map((item) => item.id === resource.id ? { ...item, isBookmarked: data.isBookmarked } : item));
      if (activeTab === "saved" && !data.isBookmarked) {
        setResources((current) => current.filter((item) => item.id !== resource.id));
      }
      if (activeTabRef.current === "saved") {
        setResourceReload((current) => current + 1);
      }
    } catch (error) {
      setResourceError(error.message || "The resource could not be saved.");
    }
  };

  const toggleHelpful = async (resource) => {
    try {
      const data = await apiRequest(`/api/study/resources/${resource.id}/helpful`, { method: "PATCH", body: JSON.stringify({}) });
      setResources((current) => current.map((item) => item.id === resource.id ? { ...item, isHelpful: data.isHelpful, helpfulCount: data.helpfulCount } : item));
    } catch (error) {
      setResourceError(error.message || "Your feedback could not be saved.");
    }
  };

  const deleteResource = async (resource) => {
    if (!window.confirm(`Delete "${resource.title}"? This removes the file from shared storage.`)) return;
    try {
      await apiRequest(`/api/study/resources/${resource.id}`, { method: "DELETE" });
      setNotice("Study resource deleted.");
      setResourceReload((current) => current + 1);
    } catch (error) {
      setResourceError(error.message || "The resource could not be deleted.");
    }
  };

  const submitReport = async (event) => {
    event.preventDefault();
    if (!reportResource) return;
    setReportSaving(true);
    setReportError("");
    try {
      const result = await apiRequest(`/api/study/resources/${reportResource.id}/reports`, {
        method: "POST",
        body: JSON.stringify({ reason: reportReason, details: reportDetails }),
      });
      setNotice(result.message || "Report submitted.");
      setReportResource(null);
      setReportDetails("");
    } catch (error) {
      setReportError(error.message || "Your report could not be submitted.");
    } finally {
      setReportSaving(false);
    }
  };

  const loadConversation = async (id) => {
    if (sending) return;
    setConversationLoading(true);
    setAssistantError("");
    try {
      const data = await apiRequest(`/api/study/ai/conversations/${id}`);
      setConversationId(id);
      setMessages(data.conversation.messages || []);
    } catch (error) {
      setAssistantError(error.message || "That study session could not be opened.");
    } finally {
      setConversationLoading(false);
    }
  };

  const startConversation = async () => {
    if (sending) return;
    setAssistantError("");
    try {
      const data = await apiRequest("/api/study/ai/conversations", { method: "POST", body: JSON.stringify({}) });
      setConversationId(data.conversation.id);
      setMessages([]);
      setConversations((current) => [
        { id: data.conversation.id, title: data.conversation.title, messageCount: 0 },
        ...current,
      ]);
    } catch (error) {
      setAssistantError(error.message || "A new study session could not be created.");
    }
  };

  const removeConversation = async (id) => {
    if (sending) return;
    try {
      await apiRequest(`/api/study/ai/conversations/${id}`, { method: "DELETE" });
      const next = conversations.filter((item) => item.id !== id);
      setConversations(next);
      if (conversationId === id) {
        if (next.length) await loadConversation(next[0].id);
        else {
          setConversationId("");
          setMessages([]);
          await startConversation();
        }
      }
    } catch (error) {
      setAssistantError(error.message || "The study session could not be deleted.");
    }
  };

  const sendMessage = async (event) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || sending) return;
    if (assistantMode === "document" && !documentResourceId) {
      setAssistantError("Choose a campus resource before asking about a document.");
      return;
    }
    setAssistantError("");
    setDraft("");
    setSending(true);

    let activeConversationId = conversationId;
    const controller = new AbortController();
    activeRequest.current = controller;
    try {
      if (!activeConversationId) {
        const created = await apiRequest("/api/study/ai/conversations", { method: "POST", body: JSON.stringify({}) });
        activeConversationId = created.conversation.id;
        setConversationId(activeConversationId);
      }
      const tempId = `local-${Date.now()}`;
      const userMessage = { _id: `${tempId}-user`, role: "user", content: message, status: "complete", mode: assistantMode };
      const assistantMessage = { _id: `${tempId}-assistant`, role: "assistant", content: "", status: "streaming", mode: assistantMode };
      setMessages((current) => [...current, userMessage, assistantMessage]);
      const result = await streamStudyMessage({
        conversationId: activeConversationId,
        message,
        mode: assistantMode,
        resourceId: documentResourceId,
        signal: controller.signal,
        onDelta: (delta) => setMessages((current) => current.map((item) =>
          item._id === assistantMessage._id ? { ...item, content: item.content + delta } : item)),
      });
      setMessages((current) => current.map((item) => {
        if (item._id === userMessage._id) return { ...item, _id: result.userMessageId };
        if (item._id === assistantMessage._id) return { ...item, _id: result.assistantMessageId, status: "complete" };
        return item;
      }));
      setConversations((current) => [
        { id: activeConversationId, title: result.title || message.slice(0, 80), messageCount: messages.length + 2 },
        ...current.filter((item) => item.id !== activeConversationId),
      ]);
    } catch (error) {
      const wasStopped = controller.signal.aborted;
      if (!wasStopped) setAssistantError(error.message || "The study assistant could not complete this request.");
      setMessages((current) => current.map((item) =>
        item.status === "streaming"
          ? {
              ...item,
              content: wasStopped ? "Response stopped." : error.message || "The study assistant could not complete this request.",
              status: "failed",
            }
          : item));
    } finally {
      activeRequest.current = null;
      setSending(false);
    }
  };

  const reviewReport = async (report, hideResource = false) => {
    try {
      if (hideResource && report.resource?._id) {
        await apiRequest(`/api/study/admin/resources/${report.resource._id}/visibility`, {
          method: "PATCH",
          body: JSON.stringify({ isHidden: true }),
        });
      }
      await apiRequest(`/api/study/admin/reports/${report._id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "reviewed" }),
      });
      setReports((current) => current.filter((item) => item._id !== report._id));
      setNotice(hideResource ? "Resource hidden and report reviewed." : "Report reviewed.");
    } catch (error) {
      setReportsError(error.message || "The report could not be updated.");
    }
  };

  return (
    <section className="space-y-5">
      <div className="overflow-hidden rounded-3xl bg-slate-950 p-6 text-white sm:flex sm:items-center sm:justify-between sm:gap-6 sm:p-8">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-2 rounded-full bg-blue-500/20 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-blue-200">
            <BookOpen size={15} /> Study Centre
          </span>
          <h2 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">Learn together. Find your next breakthrough.</h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-slate-300">
            Share course materials with your campus community and get real, AI-powered study help grounded in your questions and resources.
          </p>
        </div>
        <button type="button" onClick={() => { setUploadOpen(true); setNotice(""); }} className="mt-5 inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white sm:mt-0">
          <Upload size={17} /> Upload a resource
        </button>
      </div>

      <div className="flex gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2" role="tablist" aria-label="Study Centre sections">
        {[...resourceTabs, { id: "assistant", label: "AI study assistant" }, ...(user?.role === "admin" ? [{ id: "reports", label: "Reports" }] : [])].map((tab) => (
          <button key={tab.id} type="button" role="tab" aria-selected={activeTab === tab.id} onClick={() => { setActiveTab(tab.id); setNotice(""); }} className={`shrink-0 rounded-xl px-4 py-2.5 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 ${activeTab === tab.id ? "bg-blue-700 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"}`}>
            {tab.label}
          </button>
        ))}
      </div>

      {notice && (
        <div role="status" className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          <Check size={17} className="mt-0.5 shrink-0" />
          <span className="min-w-0 flex-1">{notice}</span>
          {readyDownload && <a href={readyDownload.fileUrl} target="_blank" rel="noreferrer" className="shrink-0 font-bold underline">Open {readyDownload.fileName}</a>}
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss message" className="shrink-0 rounded p-1 hover:bg-blue-100"><X size={15} /></button>
        </div>
      )}

      {activeTab !== "assistant" && activeTab !== "reports" && (
        <>
          <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
            <label className="relative">
              <Search size={17} className="absolute left-3 top-3.5 text-slate-400" />
              <input value={queryInput} onChange={(event) => setQueryInput(event.target.value)} maxLength={100} placeholder="Search course codes, topics, and resources" aria-label="Search study resources" className="min-h-11 w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100" />
            </label>
            <select value={category} onChange={(event) => { setCategory(event.target.value); setPage(1); }} aria-label="Filter by category" className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm">
              <option value="">All categories</option>
              {categories.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort study resources" className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm">
              <option value="recent">Newest</option>
              <option value="popular">Most viewed</option>
              <option value="downloads">Most downloaded</option>
            </select>
          </div>
          {resourceError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{resourceError}<button type="button" onClick={() => setResourceReload((current) => current + 1)} className="ml-2 font-bold underline">Retry</button></div>}
          {resourceLoading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500"><LoaderCircle size={22} className="mx-auto mb-2 animate-spin text-blue-700" />Loading study resources...</div>
          ) : !visibleResources.length ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
              <GraduationCap size={34} className="mx-auto text-blue-700" />
              <h3 className="mt-3 font-extrabold text-slate-950">{activeTab === "mine" ? "No uploads yet" : activeTab === "saved" ? "No saved resources yet" : "No study resources found"}</h3>
              <p className="mt-1 text-sm text-slate-500">{activeTab === "mine" ? "Share clear, useful course materials with your campus." : "Try a different search or check back after classmates share materials."}</p>
              {activeTab === "mine" && <button type="button" onClick={() => setUploadOpen(true)} className="mt-4 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800">Upload a resource</button>}
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {visibleResources.map((resource) => (
                <ResourceCard key={resource.id} resource={resource} user={user} onPreview={openPreview} onDownload={prepareDownload} onBookmark={toggleBookmark} onHelpful={toggleHelpful} onReport={(item) => { setReportResource(item); setReportError(""); }} onDelete={deleteResource} onProfile={onProfile} />
              ))}
            </div>
          )}
          {pagination?.pages > 1 && (
            <div className="flex items-center justify-center gap-3">
              <button type="button" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))} className="min-h-10 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold disabled:opacity-40">Previous</button>
              <span className="text-sm text-slate-500">Page {pagination.page} of {pagination.pages}</span>
              <button type="button" disabled={page >= pagination.pages} onClick={() => setPage((current) => current + 1)} className="min-h-10 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold disabled:opacity-40">Next</button>
            </div>
          )}
        </>
      )}

      {activeTab === "assistant" && (
        <div className="grid min-h-[620px] min-w-0 grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-white lg:grid-cols-[260px_minmax(0,1fr)]">
          <aside className="min-w-0 border-b border-slate-200 bg-slate-50 p-4 lg:border-b-0 lg:border-r">
            <button type="button" onClick={startConversation} disabled={sending} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-3 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50">
              <Plus size={16} /> New study session
            </button>
            <h3 className="mb-2 mt-5 text-xs font-bold uppercase tracking-wide text-slate-500">Recent sessions</h3>
            <div className="flex gap-2 overflow-x-auto lg:block lg:space-y-1">
              {conversations.map((conversation) => (
                <div key={conversation.id} className={`flex min-w-[180px] items-center rounded-xl ${conversationId === conversation.id ? "bg-blue-50 text-blue-900" : "text-slate-700 hover:bg-white"}`}>
                  <button type="button" disabled={sending} onClick={() => loadConversation(conversation.id)} className="min-w-0 flex-1 truncate px-3 py-2.5 text-left text-sm font-semibold disabled:opacity-50" title={conversation.title}>
                    {conversation.title || "New study session"}
                  </button>
                  <button type="button" disabled={sending} onClick={() => removeConversation(conversation.id)} aria-label={`Delete ${conversation.title || "study session"}`} className="mr-1 rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:opacity-40"><Trash2 size={15} /></button>
                </div>
              ))}
              {!conversationLoading && !conversations.length && <p className="text-xs text-slate-500">Your sessions will appear here.</p>}
            </div>
          </aside>

          <div className="flex min-h-[620px] min-w-0 flex-col">
            <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 sm:px-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Sparkles size={20} /></div>
              <div className="min-w-0">
                <h3 className="font-extrabold text-slate-950">Study Assistant</h3>
                <p className="text-xs text-slate-500">Powered by Gemini · Check important details against your course materials.</p>
              </div>
              <button type="button" onClick={() => conversationId && loadConversation(conversationId)} disabled={sending || !conversationId} aria-label="Reload conversation" className="ml-auto rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40"><RefreshCw size={17} /></button>
              {sending && <button type="button" onClick={() => activeRequest.current?.abort()} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Stop</button>}
            </div>

            {assistantError && <div role="alert" className="mx-4 mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 sm:mx-6"><AlertCircle size={17} className="mt-0.5 shrink-0" /><span>{assistantError}</span></div>}
            <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6" aria-live="polite">
              {conversationLoading ? (
                <div className="py-12 text-center text-sm text-slate-500"><LoaderCircle size={22} className="mx-auto mb-2 animate-spin text-blue-700" />Opening your study session...</div>
              ) : !messages.length ? (
                <div className="mx-auto max-w-lg py-12 text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-700"><MessageSquareText size={26} /></div>
                  <h4 className="mt-4 text-lg font-extrabold text-slate-950">What are you studying today?</h4>
                  <p className="mt-2 text-sm leading-6 text-slate-500">Ask for a clear explanation, guided practice, flashcards, or help understanding a campus resource.</p>
                </div>
              ) : messages.map((message, index) => (
                <div key={message._id || `${message.role}-${index}`} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[92%] rounded-2xl px-4 py-3 sm:max-w-[80%] ${message.role === "user" ? "bg-slate-950 text-white" : message.status === "failed" ? "border border-amber-200 bg-amber-50 text-amber-950" : "border border-slate-200 bg-slate-50 text-slate-800"}`}>
                    {message.resource?.title && <p className="mb-2 text-xs font-semibold opacity-70">Resource: {message.resource.title}</p>}
                    <p className="whitespace-pre-wrap break-words text-sm leading-6">{message.content || (message.status === "streaming" ? "Thinking..." : "")}</p>
                    {message.status === "streaming" && <span className="mt-2 inline-flex items-center gap-1 text-xs text-slate-500"><LoaderCircle size={13} className="animate-spin" />Generating answer</span>}
                  </div>
                </div>
              ))}
              <div ref={messagesEnd} />
            </div>

            <form onSubmit={sendMessage} className="border-t border-slate-200 bg-white p-4 sm:p-5">
              <div className="mb-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(180px,0.8fr)]">
                <label>
                  <span className="sr-only">Study assistant mode</span>
                  <select value={assistantMode} onChange={(event) => setAssistantMode(event.target.value)} disabled={sending} className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-60">
                    {assistantModes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label>
                  <span className="sr-only">Attach a study document</span>
                  <select value={documentResourceId} onChange={(event) => setDocumentResourceId(event.target.value)} disabled={sending} className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-60">
                    <option value="">No attached campus resource</option>
                    {availableResources.map((resource) => <option key={resource.id} value={resource.id}>{resource.courseCode ? `${resource.courseCode} · ` : ""}{resource.title}</option>)}
                  </select>
                </label>
              </div>
              {assistantMode === "document" && !documentResourceId && <p className="mb-2 text-xs font-semibold text-amber-800">Choose a study resource above to use document mode.</p>}
              <label className="sr-only" htmlFor="study-assistant-message">Your study question</label>
              <div className="flex items-end gap-2 rounded-2xl border border-slate-300 bg-white p-2 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100">
                <textarea id="study-assistant-message" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={4000} rows={2} placeholder="Ask a question or describe what you want to practice..." disabled={sending || conversationLoading} className="max-h-40 min-h-12 flex-1 resize-y bg-transparent px-2 py-2 text-sm outline-none disabled:opacity-60" />
                <button type="submit" disabled={sending || conversationLoading || !draft.trim()} aria-label="Send study question" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-45">
                  {sending ? <LoaderCircle size={18} className="animate-spin" /> : <Send size={18} />}
                </button>
              </div>
              <p className="mt-2 text-[11px] leading-5 text-slate-500">AI answers may contain mistakes. Verify important facts using your lecturer’s materials.</p>
            </form>
          </div>
        </div>
      )}

      {activeTab === "reports" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div><h3 className="text-lg font-extrabold text-slate-950">Resource reports</h3><p className="text-sm text-slate-500">Review reports submitted by students.</p></div>
            <button type="button" onClick={() => setResourceReload((current) => current + 1)} aria-label="Refresh reports" className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 hover:bg-slate-50"><RefreshCw size={17} /></button>
          </div>
          {reportsError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{reportsError}</div>}
          {reportsLoading ? <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Loading reports...</div> : reports.length ? reports.map((report) => (
            <article key={report._id} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h4 className="font-bold text-slate-950">{report.resource?.title || "Resource unavailable"}</h4>
                  <p className="mt-1 text-xs text-slate-500">{report.reason} · Reported by {report.reporter?._id ? <button type="button" onClick={() => onProfile?.(report.reporter)} className="hover:text-blue-700 hover:underline">{report.reporter.name}</button> : report.reporter?.name || "student"} · {formatDate(report.createdAt)}</p>
                  {report.details && <p className="mt-3 max-w-3xl whitespace-pre-wrap text-sm leading-6 text-slate-700">{report.details}</p>}
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => reviewReport(report)} className="min-h-10 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Mark reviewed</button>
                  <button type="button" onClick={() => reviewReport(report, true)} disabled={!report.resource?._id} className="min-h-10 rounded-xl bg-slate-950 px-3 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-40">Hide resource</button>
                </div>
              </div>
            </article>
          )) : <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No pending study resource reports.</div>}
        </div>
      )}

      {uploadOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeUpload(); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="study-upload-title" className="my-auto w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
            <div className="flex items-start justify-between gap-3">
              <div><h3 id="study-upload-title" className="text-xl font-extrabold text-slate-950">Upload a study resource</h3><p className="mt-1 text-sm text-slate-500">Resources are shared with students at your institution and campus.</p></div>
              <button type="button" onClick={closeUpload} aria-label="Close upload dialog" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={19} /></button>
            </div>
            <form onSubmit={submitUpload} className="mt-5 space-y-4">
              <div>
                <input ref={fileInput} type="file" accept=".pdf,.txt,application/pdf,text/plain" className="sr-only" onChange={(event) => { setUploadFile(event.target.files?.[0] || null); setUploadError(""); }} />
                <button type="button" onClick={() => fileInput.current?.click()} className="flex min-h-16 w-full items-center gap-3 rounded-xl border border-dashed border-blue-300 bg-blue-50/60 px-4 py-3 text-left hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-blue-700"><Upload size={19} /></span>
                  <span className="min-w-0"><span className="block truncate text-sm font-bold text-slate-900">{uploadFile?.name || "Choose a PDF or plain-text file"}</span><span className="mt-0.5 block text-xs text-slate-500">Use your device’s file picker · Up to 15 MB</span></span>
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Resource title" value={uploadForm.title} required maxLength={160} placeholder="e.g. Introduction to Biology lecture notes" onChange={(event) => setUploadForm((current) => ({ ...current, title: event.target.value }))} />
                <label className="block"><span className="mb-1.5 block text-sm font-semibold text-slate-800">Category</span><select value={uploadForm.category} onChange={(event) => setUploadForm((current) => ({ ...current, category: event.target.value }))} className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm">{categories.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
                <Field label="Course code" value={uploadForm.courseCode} maxLength={32} placeholder="e.g. BIO 101" onChange={(event) => setUploadForm((current) => ({ ...current, courseCode: event.target.value }))} />
                <Field label="Course title" value={uploadForm.courseTitle} maxLength={120} placeholder="e.g. General Biology" onChange={(event) => setUploadForm((current) => ({ ...current, courseTitle: event.target.value }))} />
                <Field label="Faculty" value={uploadForm.faculty} maxLength={120} placeholder="Optional" onChange={(event) => setUploadForm((current) => ({ ...current, faculty: event.target.value }))} />
                <Field label="Department" value={uploadForm.department} maxLength={120} placeholder="Optional" onChange={(event) => setUploadForm((current) => ({ ...current, department: event.target.value }))} />
                <Field label="Level" value={uploadForm.level} maxLength={40} placeholder="e.g. 200 level" onChange={(event) => setUploadForm((current) => ({ ...current, level: event.target.value }))} />
                <Field label="Semester" value={uploadForm.semester} maxLength={40} placeholder="e.g. First semester" onChange={(event) => setUploadForm((current) => ({ ...current, semester: event.target.value }))} />
              </div>
              <label className="block"><span className="mb-1.5 block text-sm font-semibold text-slate-800">Description <span className="font-normal text-slate-500">(optional)</span></span><textarea value={uploadForm.description} onChange={(event) => setUploadForm((current) => ({ ...current, description: event.target.value }))} maxLength={2000} rows={3} className="w-full resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100" placeholder="Add helpful context for classmates." /></label>
              {uploadError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{uploadError}</p>}
              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                <button type="button" disabled={uploading} onClick={closeUpload} className="min-h-11 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={uploading} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50">
                  {uploading ? <><LoaderCircle size={16} className="animate-spin" /> Uploading...</> : <><Upload size={16} /> Share resource</>}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {previewResource && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-3 sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewResource(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="study-preview-title" className="flex h-[min(90vh,900px)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <header className="flex items-center gap-3 border-b border-slate-200 p-4 sm:px-6">
              <div className="min-w-0 flex-1"><h3 id="study-preview-title" className="truncate font-extrabold text-slate-950">{previewResource.title}</h3><p className="truncate text-xs text-slate-500">{previewResource.fileName}</p></div>
              {previewResource.previewUrl && <a href={previewResource.previewUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-blue-700 px-3 py-2 text-xs font-bold text-white hover:bg-blue-800"><ArrowDownToLine size={15} /> Open file</a>}
              <button type="button" onClick={() => setPreviewResource(null)} aria-label="Close resource preview" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={19} /></button>
            </header>
            {previewLoading ? <div className="grid flex-1 place-items-center text-sm text-slate-500"><LoaderCircle size={22} className="animate-spin text-blue-700" /></div>
              : previewError ? <div role="alert" className="m-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{previewError}</div>
                : previewResource.previewUrl ? <iframe src={previewResource.previewUrl} title={`Preview of ${previewResource.title}`} className="min-h-0 flex-1 bg-slate-100" />
                  : <div className="grid flex-1 place-items-center text-sm text-slate-500">No preview is available for this resource.</div>}
          </section>
        </div>
      )}

      {reportResource && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/60 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !reportSaving) setReportResource(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="study-report-title" className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3"><div><h3 id="study-report-title" className="font-extrabold text-slate-950">Report this resource</h3><p className="mt-1 text-sm text-slate-500">{reportResource.title}</p></div><button type="button" onClick={() => setReportResource(null)} disabled={reportSaving} aria-label="Close report dialog" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button></div>
            <form onSubmit={submitReport} className="mt-5 space-y-4">
              <label className="block"><span className="mb-1.5 block text-sm font-semibold">Reason</span><select value={reportReason} onChange={(event) => setReportReason(event.target.value)} className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="INACCURATE">Inaccurate or misleading</option><option value="COPYRIGHT">Copyright concern</option><option value="INAPPROPRIATE">Inappropriate content</option><option value="OTHER">Other</option></select></label>
              <label className="block"><span className="mb-1.5 block text-sm font-semibold">Details <span className="font-normal text-slate-500">(optional)</span></span><textarea value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} maxLength={1000} rows={4} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm" /></label>
              {reportError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{reportError}</p>}
              <button type="submit" disabled={reportSaving} className="min-h-11 w-full rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50">{reportSaving ? "Submitting..." : "Submit report"}</button>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
