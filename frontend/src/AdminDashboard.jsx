import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  BellRing,
  CreditCard,
  Newspaper,
  ShoppingBag,
  ShieldAlert,
  ShieldCheck,
  Store,
  Users,
} from "lucide-react";
import { apiRequest } from "./services/api.js";
import { CampusServicesAdmin } from "./CampusServices.jsx";
import campusConnectLogo from "./assets/cclogo.jpeg";
import AdminBroadcasts from "./AdminBroadcasts.jsx";

const sections = [
  { id: "Overview", icon: Activity },
  { id: "Users", icon: Users },
  { id: "Student verification", icon: ShieldCheck },
  { id: "Seller applications", icon: Store },
  { id: "Campus Services", label: "Services", icon: Store },
  { id: "Campus News", label: "Update", icon: Newspaper },
  { id: "Broadcast notifications", icon: BellRing },
  { id: "Content moderation", icon: ShieldAlert },
  { id: "Reports", icon: ShieldAlert },
  { id: "Disputes", icon: ShoppingBag },
  { id: "Payments", icon: CreditCard },
  { id: "Seller payouts", icon: CreditCard },
];

const emptyNewsForm = {
  title: "",
  content: "",
  image: "",
  category: "General Announcements",
  isPublished: true,
};

const newsCategories = [
  "General Announcements",
  "Academic Updates",
  "Examination Information",
  "Student Activities",
  "Campus Events",
  "Sports",
  "University Management",
  "Emergency Notices",
];

const dateLabel = (value) =>
  value ? new Date(value).toLocaleString() : "Not available";

function AdminDashboard({
  onProfile,
  initialVerificationId = "",
  onInitialVerificationHandled,
}) {
  const [section, setSection] = useState("Overview");
  const [authorized, setAuthorized] = useState(false);
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [userPage, setUserPage] = useState(1);
  const [userPagination, setUserPagination] = useState(null);
  const [userSearch, setUserSearch] = useState("");
  const [usersLoading, setUsersLoading] = useState(false);
  const [news, setNews] = useState([]);
  const [newsForm, setNewsForm] = useState(emptyNewsForm);
  const [editingNewsId, setEditingNewsId] = useState("");
  const [reports, setReports] = useState([]);
  const [vibeReports, setVibeReports] = useState([]);
  const [postReports, setPostReports] = useState([]);
  const [moderationPosts, setModerationPosts] = useState([]);
  const [moderationListings, setModerationListings] = useState([]);
  const [contentPage, setContentPage] = useState(1);
  const [postPagination, setPostPagination] = useState(null);
  const [listingPagination, setListingPagination] = useState(null);
  const [disputes, setDisputes] = useState([]);
  const [payments, setPayments] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [payoutSavingId, setPayoutSavingId] = useState("");
  const [refundVerifyingId, setRefundVerifyingId] = useState("");
  const [sellerApplications, setSellerApplications] = useState([]);
  const [sellerApplicationsPage, setSellerApplicationsPage] = useState(1);
  const [sellerApplicationsStatus, setSellerApplicationsStatus] = useState("PENDING");
  const [sellerApplicationsSearch, setSellerApplicationsSearch] = useState("");
  const [sellerApplicationsQuery, setSellerApplicationsQuery] = useState("");
  const [sellerApplicationsCounts, setSellerApplicationsCounts] = useState({ PENDING: 0, APPROVED: 0, REJECTED: 0, SUSPENDED: 0 });
  const [sellerApplicationsPagination, setSellerApplicationsPagination] = useState(null);
  const [sellerApplicationsLoading, setSellerApplicationsLoading] = useState(false);
  const [sellerApplicationSavingId, setSellerApplicationSavingId] = useState("");
  const [verifications, setVerifications] = useState([]);
  const [verificationStatusFilter, setVerificationStatusFilter] = useState("pending");
  const [verificationDetail, setVerificationDetail] = useState(null);
  const [verificationDocumentUrl, setVerificationDocumentUrl] = useState("");
  const [verificationReviewStatus, setVerificationReviewStatus] = useState("approved");
  const [verificationReason, setVerificationReason] = useState("");
  const [verificationInternalNote, setVerificationInternalNote] = useState("");
  const [verificationSaving, setVerificationSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savingNews, setSavingNews] = useState(false);
  const [newsImageFile, setNewsImageFile] = useState(null);
  const [newsImagePreview, setNewsImagePreview] = useState("");

  const loadOverview = useCallback(async () => {
    setCheckingAccess(true);
    try {
      const data = await apiRequest("/api/admin/overview");
      setOverview(data);
      setAuthorized(true);
      setError("");
    } catch (requestError) {
      setAuthorized(false);
      setError(requestError.message || "Administrator access is required.");
    } finally {
      setCheckingAccess(false);
    }

  }, []);

  const loadDisputes = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest("/api/admin/disputes");
      setDisputes(data.disputes || []);
    } catch (requestError) {
      setError(requestError.message || "Could not load marketplace disputes.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadPayments = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest("/api/admin/payments");
      setPayments(data.payments || []);
    } catch (requestError) {
      setError(requestError.message || "Could not load payment records.");
    } finally {
      setLoading(false);
    }
  }, []);

  const verifyRefundStatus = async (payment) => {
    setRefundVerifyingId(payment._id);
    setError("");
    try {
      const result = await apiRequest(`/api/admin/payments/${payment._id}/verify-refund`, {
        method: "POST",
      });
      setError("");
      await loadPayments();
      if (result.message) setNotice(result.message);
    } catch (requestError) {
      setError(requestError.message || "Could not verify the refund status.");
    } finally {
      setRefundVerifyingId("");
    }
  };

  const loadPayouts = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest("/api/admin/payouts");
      setPayouts(data.payouts || []);
    } catch (requestError) {
      setError(requestError.message || "Could not load the seller payout queue.");
    } finally {
      setLoading(false);
    }
  }, []);

  const recordManualPayout = async (payout) => {
    if (!window.confirm("Only continue after the bank transfer has actually completed. Record this payout as paid?")) return;
    const externalTransferReference = window.prompt("Enter the completed bank transfer reference:");
    if (!externalTransferReference?.trim()) return;
    setPayoutSavingId(payout._id);
    setError("");
    try {
      await apiRequest(`/api/payouts/${payout._id}/complete-manual`, {
        method: "POST",
        body: JSON.stringify({ externalTransferReference: externalTransferReference.trim() }),
      });
      await loadPayouts();
    } catch (requestError) {
      setError(requestError.message || "Could not record the manual payout.");
    } finally {
      setPayoutSavingId("");
    }
  };

  const loadSellerApplications = useCallback(async () => {
    setSellerApplicationsLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: String(sellerApplicationsPage),
        limit: "20",
        status: sellerApplicationsStatus,
      });
      if (sellerApplicationsQuery) params.set("search", sellerApplicationsQuery);
      const data = await apiRequest(`/api/admin/seller-applications?${params}`);
      setSellerApplications(data.applications || []);
      setSellerApplicationsPagination(data.pagination || null);
      setSellerApplicationsCounts(data.counts || { PENDING: 0, APPROVED: 0, REJECTED: 0, SUSPENDED: 0 });
    } catch (requestError) {
      setError(requestError.message || "Could not load seller applications.");
    } finally {
      setSellerApplicationsLoading(false);
    }
  }, [sellerApplicationsPage, sellerApplicationsStatus, sellerApplicationsQuery]);

  const loadVerifications = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest(`/api/verification/admin/pending?status=${encodeURIComponent(verificationStatusFilter)}`);
      setVerifications(Array.isArray(data.verifications) ? data.verifications : []);
    } catch (requestError) {
      setError(requestError.message || "Could not load student verification applications.");
    } finally {
      setLoading(false);
    }
  }, [verificationStatusFilter]);

  const openVerificationDetail = async (application) => {
    setError("");
    setNotice("");
    setVerificationDetail(null);
    setVerificationDocumentUrl("");
    setVerificationReason(application.status === "flagged" ? application.rejectionReason || "" : "");
    setVerificationInternalNote("");
    setVerificationReviewStatus(application.status === "flagged" ? "flagged" : "approved");
    try {
      const [detailData, documentData] = await Promise.all([
        apiRequest(`/api/verification/admin/${application._id}`),
        apiRequest(`/api/verification/admin/${application._id}/document`),
      ]);
      setVerificationDetail(detailData.verification);
      setVerificationDocumentUrl(documentData.url || "");
    } catch (requestError) {
      setError(requestError.message || "Could not securely open this verification application.");
    }
  };

  const reviewVerification = async (event) => {
    event.preventDefault();
    if (!verificationDetail?._id) return;
    if (["flagged", "rejected"].includes(verificationReviewStatus) && !verificationReason.trim()) {
      setError("Provide a reason before flagging or rejecting this application.");
      return;
    }
    setVerificationSaving(true);
    setError("");
    setNotice("");
    try {
      const data = await apiRequest(`/api/verification/admin/${verificationDetail._id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: verificationReviewStatus,
          rejectionReason: verificationReason,
          internalNote: verificationInternalNote,
        }),
      });
      setVerificationDetail(data.verification);
      setNotice(data.message || "Verification decision recorded.");
      await loadVerifications();
    } catch (requestError) {
      setError(requestError.message || "Could not record the verification decision.");
    } finally {
      setVerificationSaving(false);
    }
  };

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: String(userPage),
        limit: "20",
      });
      if (userSearch.trim()) params.set("search", userSearch.trim());
      const data = await apiRequest(`/api/admin/users?${params}`);
      setUsers(data.users || []);
      setUserPagination(data.pagination || null);
    } catch (requestError) {
      setError(requestError.message || "Could not load campus users.");
    } finally {
      setUsersLoading(false);
    }
  }, [userPage, userSearch]);

  const loadNews = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest("/api/news/admin");
      setNews(data.news || []);
    } catch (requestError) {
      setError(requestError.message || "Could not load campus news.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [messagingData, vibeData, postData] = await Promise.all([
        apiRequest("/api/admin/reports/messages"),
        apiRequest("/api/matching/admin/reports"),
        apiRequest("/api/admin/reports/posts"),
      ]);
      setReports(messagingData.reports || []);
      setVibeReports(vibeData.reports || []);
      setPostReports(postData.reports || []);
    } catch (requestError) {
      setError(requestError.message || "Could not load moderation reports.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadModeratedContent = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: String(contentPage),
        limit: "20",
      });
      const [postData, listingData] = await Promise.all([
        apiRequest(`/api/admin/posts?${params}`),
        apiRequest(`/api/admin/marketplace-listings?${params}`),
      ]);
      setModerationPosts(postData.posts || []);
      setModerationListings(listingData.listings || []);
      setPostPagination(postData.pagination || null);
      setListingPagination(listingData.pagination || null);
    } catch (requestError) {
      setError(requestError.message || "Could not load content for moderation.");
    } finally {
      setLoading(false);
    }
  }, [contentPage]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (!authorized) return;
    if (section === "Users") loadUsers();
    if (section === "Campus News") loadNews();
    if (section === "Reports") loadReports();
    if (section === "Content moderation") loadModeratedContent();
    if (section === "Disputes") loadDisputes();
    if (section === "Payments") loadPayments();
    if (section === "Seller payouts") loadPayouts();
    if (section === "Seller applications") loadSellerApplications();
    if (section === "Student verification") loadVerifications();
  }, [authorized, section, loadNews, loadReports, loadUsers, loadDisputes, loadPayments, loadPayouts, loadSellerApplications, loadModeratedContent, loadVerifications]);

  useEffect(() => {
    if (!authorized || !initialVerificationId) return undefined;
    let active = true;
    setSection("Student verification");
    setVerificationStatusFilter("all");
    setVerificationDetail(null);
    setVerificationDocumentUrl("");
    setVerificationReviewStatus("approved");
    setVerificationReason("");
    setVerificationInternalNote("");
    setError("");
    Promise.all([
      apiRequest(`/api/verification/admin/${encodeURIComponent(initialVerificationId)}`),
      apiRequest(`/api/verification/admin/${encodeURIComponent(initialVerificationId)}/document`),
    ]).then(([detailData, documentData]) => {
      if (!active) return;
      setVerificationDetail(detailData.verification);
      setVerificationDocumentUrl(documentData.url || "");
      setVerificationReviewStatus(detailData.verification.status === "flagged" ? "flagged" : "approved");
      setVerificationReason(detailData.verification.rejectionReason || "");
    }).catch((requestError) => {
      if (active) setError(requestError.message || "Could not securely open this verification application.");
    }).finally(() => {
      if (active) onInitialVerificationHandled?.("");
    });
    return () => { active = false; };
  }, [authorized, initialVerificationId, onInitialVerificationHandled]);

  useEffect(() => {
    setUserPage(1);
  }, [userSearch]);

  async function updateRestriction(account) {
    const restricted = !account.isRestricted;
    let reason = "";
    if (restricted) {
      reason = window.prompt(
        `Reason for restricting ${account.name} (max 300 characters):`,
      );
      if (reason === null) return;
    } else if (
      !window.confirm(`Restore access for ${account.name}?`)
    ) {
      return;
    }

    setError("");
    setNotice("");
    try {
      const data = await apiRequest(
        `/api/admin/users/${account._id}/restriction`,
        {
          method: "PATCH",
          body: JSON.stringify({ restricted, reason }),
        },
      );
      setNotice(data.message || "Account access updated.");
      await Promise.all([loadUsers(), loadOverview()]);
    } catch (requestError) {
      setError(requestError.message || "Could not update account access.");
    }
  }

  async function reviewSellerApplication(application, status) {
    const applicantName = application.seller?.name || "this student";
    if (!window.confirm(`Confirm ${status.toLowerCase()} for ${applicantName}?`)) return;
    const reviewNote = window.prompt(
      status === "APPROVED"
        ? `Optional note for ${applicantName} (up to 500 characters):`
        : `Reason for ${status.toLowerCase()} ${applicantName} (5 to 500 characters):`,
      application.reviewNote || "",
    );
    if (reviewNote === null) return;
    if (status !== "APPROVED" && reviewNote.trim().length < 5) {
      setError("Enter a review reason of at least five characters.");
      return;
    }
    setSellerApplicationSavingId(application._id);
    setError("");
    setNotice("");
    try {
      const data = await apiRequest(`/api/admin/seller-applications/${application._id}`, {
        method: "PATCH",
        body: JSON.stringify({ status, reviewNote }),
      });
      setNotice(data.message || "Seller application updated.");
      await loadSellerApplications();
    } catch (requestError) {
      setError(requestError.message || "Could not update this seller application.");
    } finally {
      setSellerApplicationSavingId("");
    }
  }

  function editNews(item) {
    setEditingNewsId(item._id);
    setNewsImageFile(null);
    setNewsImagePreview(item.image || "");
    setNewsForm({
      title: item.title || "",
      content: item.content || "",
      image: item.image || "",
      category: item.category || "General Announcements",
      isPublished: Boolean(item.isPublished),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetNewsForm() {
    setEditingNewsId("");
    setNewsForm(emptyNewsForm);
    setNewsImageFile(null);
    setNewsImagePreview("");
  }

  async function saveNews(event) {
    event.preventDefault();
    setSavingNews(true);
    setError("");
    setNotice("");
    try {
      const formData = new FormData();
      formData.set("title", newsForm.title);
      formData.set("content", newsForm.content);
      formData.set("category", newsForm.category);
      formData.set("isPublished", String(newsForm.isPublished));
      if (!newsImageFile && !editingNewsId) formData.set("image", newsForm.image);
      if (newsImageFile) formData.set("image", newsImageFile);
      const data = await apiRequest(
        editingNewsId ? `/api/news/${editingNewsId}` : "/api/news",
        {
          method: editingNewsId ? "PATCH" : "POST",
          body: formData,
        },
      );
      setNotice(data.message || "Campus news saved.");
      resetNewsForm();
      await loadNews();
    } catch (requestError) {
      setError(requestError.message || "Could not save campus news.");
    } finally {
      setSavingNews(false);
    }
  }

  async function deleteNews(item) {
    if (!window.confirm(`Delete "${item.title}"? This cannot be undone.`)) {
      return;
    }
    setError("");
    setNotice("");
    try {
      const data = await apiRequest(`/api/news/${item._id}`, {
        method: "DELETE",
      });
      setNotice(data.message || "Campus news deleted.");
      if (editingNewsId === item._id) resetNewsForm();
      await loadNews();
    } catch (requestError) {
      setError(requestError.message || "Could not delete campus news.");
    }
  }

  async function reviewVibeReport(reportId, status) {
    try {
      setError("");
      const data = await apiRequest(
        `/api/matching/admin/reports/${reportId}`,
        { method: "PATCH", body: JSON.stringify({ status }) },
      );
      setNotice(data.message || "VibeCheck report reviewed.");
      await loadReports();
    } catch (requestError) {
      setError(requestError.message || "Could not review VibeCheck report.");
    }
  }

  async function reviewPostReport(reportId, status) {
    setError("");
    setNotice("");
    try {
      const data = await apiRequest(`/api/admin/reports/posts/${reportId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice(data.message || "Post report review saved.");
      await loadReports();
    } catch (requestError) {
      setError(requestError.message || "Could not review this post report.");
    }
  }

  async function reviewMessageReport(report, status) {
    const note = window.prompt("Optional moderation note (max 500 characters):");
    if (note === null) return;
    try {
      setError("");
      const data = await apiRequest(
        `/api/admin/reports/messages/${report._id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ status, note }),
        },
      );
      setNotice(data.message || "Messaging report reviewed.");
      await loadReports();
    } catch (requestError) {
      setError(requestError.message || "Could not review messaging report.");
    }
  }

  async function removeModeratedContent(type, item) {
    const label = type === "post" ? "post" : "marketplace listing";
    const title = type === "post"
      ? item.text?.slice(0, 100) || "Post with media"
      : item.title;
    if (!window.confirm(`Remove this ${label}: "${title}"?`)) return;
    const reason = window.prompt("Optional moderation reason (up to 300 characters):");
    if (reason === null) return;

    setError("");
    setNotice("");
    try {
      const endpoint = type === "post"
        ? `/api/admin/posts/${item._id}`
        : `/api/admin/marketplace-listings/${item._id}`;
      const data = await apiRequest(endpoint, {
        method: "DELETE",
        body: JSON.stringify({ reason }),
      });
      setNotice(data.message || `${label} removed.`);
      await loadModeratedContent();
    } catch (requestError) {
      setError(requestError.message || `Could not remove this ${label}.`);
    }
  }

  if (checkingAccess) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Verifying administrator access...
      </div>
    );
  }
  if (!authorized) {
    return (
      <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        {error || "Administrator access is required."}
      </div>
    );
  }

  return (
    <section className="space-y-5">
      <header className="rounded-3xl bg-slate-950 p-6 text-white sm:p-8">
        <div className="flex items-center gap-3">
          <img
            src={campusConnectLogo}
            alt="Campus Connect logo"
            className="h-12 w-12 rounded-xl bg-white object-contain p-1"
          />
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-200">
              Campus Connect
            </p>
            <h3 className="mt-1 text-2xl font-extrabold sm:text-3xl">
              Admin Dashboard
            </h3>
          </div>
        </div>
        <p className="mt-3 text-sm text-blue-100">
          Manage users, services, campus news, and submitted reports.
        </p>
      </header>

      <nav className="flex gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2">
        {sections.map(({ id, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setSection(id);
              setError("");
              setNotice("");
            }}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold ${
              section === id
                ? "bg-blue-700 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Icon size={16} /> {id}
          </button>
        ))}
      </nav>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
          {notice}
        </div>
      )}

      {section === "Overview" && (
        <div className="space-y-5">
          {!overview ? (
            <p className="rounded-xl bg-white p-6 text-sm text-slate-500">
              Loading campus overview...
            </p>
          ) : (
            <>
              <p className="text-sm text-slate-500">
                Counts cover all accounts registered at {overview.scope}. Online status reflects authenticated active Socket.IO connections.
              </p>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  ["Total users", overview.counts.totalUsers],
                  ["Verified students", overview.counts.verifiedStudents],
                  ["Online users", overview.counts.onlineUsers],
                  ["Offline users", overview.counts.offlineUsers],
                  ["Active posts", overview.counts.totalPosts],
                  ["Active listings", overview.counts.activeListings],
                  ["Orders", overview.counts.totalOrders],
                  ["Open disputes", overview.counts.openDisputes],
                  ["Campus services", overview.counts.totalServices],
                  ["Active services", overview.counts.activeServices],
                  ["Pending service requests", overview.counts.pendingServiceRequests],
                  ["Service views", overview.counts.serviceViews],
                  ["Service actions · 30 days", overview.counts.serviceActivityLast30Days],
                ].map(([label, value]) => (
                  <article key={label} className="rounded-2xl border border-slate-200 bg-white p-5">
                    <p className="text-sm font-semibold text-slate-500">{label}</p>
                    <p className="mt-2 text-3xl font-extrabold text-slate-900">{value}</p>
                  </article>
                ))}
              </div>
              <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <h3 className="font-extrabold">Most-viewed service categories</h3>
                <p className="mt-1 text-sm text-slate-500">Based on service listing views and listing volume at your campus.</p>
                {overview.popularServiceCategories?.length ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {overview.popularServiceCategories.map((category) => (
                      <span key={category._id} className="rounded-full bg-blue-50 px-3 py-1.5 text-sm font-semibold text-blue-800">
                        {category._id} · {category.views} views
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-slate-500">No service activity has been recorded yet.</p>
                )}
              </section>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {sections.slice(1).map(({ id, icon: Icon }) => (
                  <button key={id} type="button" onClick={() => setSection(id)} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left font-bold hover:border-blue-300 hover:bg-blue-50">
                    <Icon size={19} className="text-blue-700" /> Open {id}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {section === "Users" && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
          <div>
            <h4 className="text-lg font-extrabold">User management</h4>
            <p className="mt-1 text-sm text-slate-500">Student accounts at your campus. Admin roles cannot be changed here.</p>
          </div>
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 sm:max-w-md">
            <Users size={17} className="text-slate-400" />
            <input value={userSearch} onChange={(event) => setUserSearch(event.target.value)} placeholder="Search name, username, or email" className="w-full text-sm outline-none" />
          </label>
          {usersLoading ? (
            <p className="py-8 text-center text-sm text-slate-500">Loading users...</p>
          ) : users.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">No users found.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {users.map((account) => (
                <article key={account._id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <button type="button" onClick={() => onProfile?.(account)} aria-label={`Open ${account.name}'s profile`} className="shrink-0 rounded-full">
                      {account.profile?.avatar ? <img src={account.profile.avatar} alt="" className="h-11 w-11 rounded-full object-cover" /> : <span className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700">{account.name?.[0] || "S"}</span>}
                    </button>
                    <div className="min-w-0">
                      <button type="button" onClick={() => onProfile?.(account)} className="truncate text-left font-bold hover:text-blue-700 hover:underline">{account.name}</button>
                      {account.username && <p className="truncate text-xs text-slate-500">@{account.username}</p>}
                      <p className="truncate text-xs text-slate-500">{account.email}</p>
                      <p className="mt-1 text-xs text-slate-500">Joined {dateLabel(account.createdAt)} · {account.isVerifiedStudent ? "Verified" : "Unverified"} · {account.isOnline ? "Online" : "Offline"}</p>
                      {account.isRestricted && <p className="mt-1 text-xs text-red-700">Restricted: {account.restrictionReason || "No reason recorded"}</p>}
                    </div>
                  </div>
                  {account.role === "student" && (
                    <button type="button" onClick={() => updateRestriction(account)} className={`rounded-lg px-3 py-2 text-xs font-bold ${account.isRestricted ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>
                      {account.isRestricted ? "Restore access" : "Restrict account"}
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
          {userPagination && userPagination.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 pt-4 text-sm">
              <span className="text-slate-500">Page {userPagination.page} of {userPagination.totalPages} · {userPagination.total} accounts</span>
              <div className="flex gap-2">
                <button type="button" disabled={userPage <= 1} onClick={() => setUserPage((page) => page - 1)} className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40">Previous</button>
                <button type="button" disabled={userPage >= userPagination.totalPages} onClick={() => setUserPage((page) => page + 1)} className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40">Next</button>
              </div>
            </div>
          )}
        </div>
      )}

      {section === "Campus Services" && <CampusServicesAdmin onOpenProfile={onProfile} />}

      {section === "Seller applications" && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h4 className="text-lg font-extrabold">Campus seller applications</h4>
              <p className="mt-1 text-sm text-slate-500">Approve only existing, unrestricted seller accounts. Rejected or suspended applicants cannot manage seller listings or payouts.</p>
            </div>
            <label className="text-sm font-semibold">
              Application status
              <select
                value={sellerApplicationsStatus}
                onChange={(event) => {
                  setSellerApplicationsStatus(event.target.value);
                  setSellerApplicationsPage(1);
                }}
                className="mt-1 block min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 sm:w-48"
              >
                <option value="PENDING">Pending review</option>
                <option value="ALL">All applications</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ["Pending", sellerApplicationsCounts.PENDING],
              ["Approved", sellerApplicationsCounts.APPROVED],
              ["Rejected", sellerApplicationsCounts.REJECTED],
            ].map(([label, count]) => (
              <div key={label} className="rounded-xl bg-slate-50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
                <p className="mt-1 text-xl font-extrabold">{count}</p>
              </div>
            ))}
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setSellerApplicationsPage(1);
              setSellerApplicationsQuery(sellerApplicationsSearch.trim());
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <label className="sr-only" htmlFor="seller-application-search">Search applications</label>
            <input id="seller-application-search" value={sellerApplicationsSearch} onChange={(event) => setSellerApplicationsSearch(event.target.value)} maxLength={100} placeholder="Search applicant, email, username, or store" className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            <button type="submit" className="min-h-11 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white">Search</button>
            {sellerApplicationsQuery && <button type="button" onClick={() => { setSellerApplicationsSearch(""); setSellerApplicationsQuery(""); setSellerApplicationsPage(1); }} className="min-h-11 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold">Clear search</button>}
          </form>
          {sellerApplicationsLoading ? (
            <p className="py-8 text-center text-sm text-slate-500">Loading seller applications...</p>
          ) : sellerApplications.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">No applications in this status.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {sellerApplications.map((application) => (
                <article key={application._id} className="flex flex-col gap-4 py-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <button type="button" disabled={!application.seller?._id} onClick={() => onProfile?.(application.seller)} aria-label={`Open ${application.seller?.name || "student"}'s profile`} className="shrink-0 rounded-full disabled:cursor-default">
                      {application.seller?.profile?.avatar
                        ? <img src={application.seller.profile.avatar} alt="" className="h-11 w-11 rounded-full object-cover" />
                        : <span className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700">{application.seller?.name?.[0] || "S"}</span>}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button" disabled={!application.seller?._id} onClick={() => onProfile?.(application.seller)} className="font-bold hover:text-blue-700 hover:underline disabled:no-underline">{application.applicantName || application.seller?.name || "Student"}</button>
                        {application.seller?.username && <span className="text-xs text-slate-500">@{application.seller.username}</span>}
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold">{application.status}</span>
                      </div>
                      <p className="mt-1 break-all text-xs text-slate-500">{application.seller?.email}</p>
                      <p className="mt-1 text-xs text-slate-600">Phone: {application.applicantPhone || "Not provided"} · Contact: {application.contactEmail || "Not provided"}</p>
                      {application.contactInfo && <p className="mt-1 break-words text-xs text-slate-600">Additional contact: {application.contactInfo}</p>}
                      <p className="mt-1 text-xs text-slate-500">
                        {application.seller?.isVerifiedStudent ? "Verified student" : "Unverified"} · {application.seller?.isRestricted ? "Restricted" : "Unrestricted"} · Applied {dateLabel(application.createdAt)}
                      </p>
                      <h5 className="mt-3 font-semibold">{application.businessName}</h5>
                      <p className="mt-1 text-xs font-semibold text-blue-700">{(application.categories || []).join(" · ")}</p>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{application.description}</p>
                      {application.additionalInfo && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600"><span className="font-semibold">Additional information:</span> {application.additionalInfo}</p>}
                      {application.reviewNote && <p className="mt-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Review note: {application.reviewNote}</p>}
                      {application.history?.length > 0 && (
                        <details className="mt-3 rounded-xl border border-slate-200 p-3">
                          <summary className="cursor-pointer text-sm font-semibold">Application history ({application.history.length})</summary>
                          <ol className="mt-3 space-y-3">
                            {application.history.map((entry, index) => (
                              <li key={`${entry._id || entry.changedAt}-${index}`} className="border-t border-slate-100 pt-3 text-xs">
                                <p className="font-bold">{entry.status} · {dateLabel(entry.changedAt)}</p>
                                {entry.businessName && <p className="mt-1">{entry.businessName}{entry.applicantName ? ` · ${entry.applicantName}` : ""}</p>}
                                {entry.reviewNote && <p className="mt-1 whitespace-pre-wrap text-slate-600">{entry.reviewNote}</p>}
                              </li>
                            ))}
                          </ol>
                        </details>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 sm:pl-14">
                    {application.status === "PENDING" && (
                      <button
                        type="button"
                        disabled={sellerApplicationSavingId === application._id || !application.seller?._id || application.seller?.isRestricted}
                        onClick={() => reviewSellerApplication(application, "APPROVED")}
                        className="min-h-10 rounded-lg bg-green-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-40"
                      >
                        Approve seller
                      </button>
                    )}
                    {application.status === "PENDING" && (
                      <button
                        type="button"
                        disabled={sellerApplicationSavingId === application._id}
                        onClick={() => reviewSellerApplication(application, "REJECTED")}
                        className="min-h-10 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold"
                      >
                        Reject
                      </button>
                    )}
                    {application.status === "APPROVED" && (
                      <button
                        type="button"
                        disabled={sellerApplicationSavingId === application._id}
                        onClick={() => reviewSellerApplication(application, "SUSPENDED")}
                        className="min-h-10 rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700"
                      >
                        Suspend seller
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
          {sellerApplicationsPagination && sellerApplicationsPagination.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 pt-4 text-sm">
              <span className="text-slate-500">Page {sellerApplicationsPagination.page} of {sellerApplicationsPagination.totalPages}</span>
              <div className="flex gap-2">
                <button type="button" disabled={sellerApplicationsPage <= 1} onClick={() => setSellerApplicationsPage((page) => page - 1)} className="min-h-10 rounded-lg border border-slate-200 px-3 disabled:opacity-40">Previous</button>
                <button type="button" disabled={sellerApplicationsPage >= sellerApplicationsPagination.totalPages} onClick={() => setSellerApplicationsPage((page) => page + 1)} className="min-h-10 rounded-lg border border-slate-200 px-3 disabled:opacity-40">Next</button>
              </div>
            </div>
          )}
        </section>
      )}

      {section === "Disputes" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-3">
            <div><h4 className="text-lg font-extrabold">Marketplace disputes</h4><p className="mt-1 text-sm text-slate-500">Dispute and payment status for orders involving your campus.</p></div>
            <button type="button" onClick={loadDisputes} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold">Refresh</button>
          </div>
          {loading ? <p className="py-8 text-center text-sm text-slate-500">Loading disputes...</p> : disputes.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">No marketplace disputes.</p> : (
            <div className="mt-3 divide-y divide-slate-100">
              {disputes.map((dispute) => (
                <article key={dispute._id} className="py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold">{dispute.reason}</p>
                    <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">{dispute.status}</span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{dispute.description}</p>
                  <p className="mt-2 text-xs text-slate-500">Buyer: <button type="button" disabled={!dispute.buyer?._id} onClick={() => onProfile?.(dispute.buyer)} className="hover:text-blue-700 hover:underline disabled:no-underline">{dispute.buyer?.name || "Student"}</button> · Seller: <button type="button" disabled={!dispute.seller?._id} onClick={() => onProfile?.(dispute.seller)} className="hover:text-blue-700 hover:underline disabled:no-underline">{dispute.seller?.name || "Student"}</button> · {dateLabel(dispute.createdAt)}</p>
                  {dispute.order && <p className="mt-1 text-xs text-slate-500">Order {dispute.order._id} · {dispute.order.status} · Payment {dispute.order.paymentStatus} · ₦{Number(dispute.order.totalAmount || 0).toLocaleString()}</p>}
                  {dispute.resolutionNote && <p className="mt-2 text-xs text-slate-600">Resolution note: {dispute.resolutionNote}</p>}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {section === "Payments" && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h4 className="text-lg font-extrabold">Marketplace payments</h4>
              <p className="mt-1 text-sm text-slate-500">Flutterwave payments and historical Paystack transactions for your campus.</p>
            </div>
            <button type="button" onClick={loadPayments} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold">Refresh</button>
          </div>
          {loading ? <p className="py-8 text-center text-sm text-slate-500">Loading payment records...</p> : payments.length === 0 ? <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">No payment records found.</p> : (
            <div className="divide-y divide-slate-100">
              {payments.map((payment) => (
                <article key={payment._id} className="py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold">{payment.provider || "PAYSTACK"} · {payment.status}</p>
                    <p className="font-extrabold">{payment.currency || "NGN"} {Number(payment.amount || 0).toLocaleString()}</p>
                  </div>
                  <p className="mt-1 break-all text-xs text-slate-600">Transaction reference: {payment.providerReference || payment.reference}</p>
                  {payment.providerTransactionId && <p className="mt-1 break-all text-xs text-slate-600">Provider transaction ID: {payment.providerTransactionId}</p>}
                  <p className="mt-1 text-xs text-slate-500">Order {payment.order?._id || payment.order || "Unavailable"} · {payment.order?.status || "Unknown"} · Buyer <button type="button" disabled={!payment.buyer?._id} onClick={() => onProfile?.(payment.buyer)} className="hover:text-blue-700 hover:underline disabled:no-underline">{payment.buyer?.name || "Student"}</button> · {dateLabel(payment.paidAt || payment.createdAt)}</p>
                  <p className="mt-1 text-xs text-slate-500">Refund: {payment.refundStatus || "NONE"}{payment.refundAmount ? ` · ${payment.currency || "NGN"} ${Number(payment.refundAmount).toLocaleString()}` : ""}{payment.refundProviderId ? ` · ${payment.refundProviderId}` : ""}</p>
                  {payment.provider === "FLUTTERWAVE" && payment.refundStatus === "PENDING" && payment.refundProviderId && (
                    <button type="button" disabled={Boolean(refundVerifyingId)} onClick={() => verifyRefundStatus(payment)} className="mt-2 rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-bold text-amber-900 disabled:opacity-50">
                      {refundVerifyingId === payment._id ? "Checking Flutterwave..." : "Check refund status"}
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {section === "Seller payouts" && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h4 className="text-lg font-extrabold">Seller payout queue</h4>
              <p className="mt-1 text-sm text-slate-500">Delivery-verified payouts remain pending until an administrator completes the transfer outside Campus Connect and records it in the finance process.</p>
            </div>
            <button type="button" onClick={loadPayouts} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold">Refresh</button>
          </div>
          {loading ? <p className="py-8 text-center text-sm text-slate-500">Loading payout queue...</p> : payouts.length === 0 ? <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">No payout records found.</p> : (
            <div className="divide-y divide-slate-100">
              {payouts.map((payout) => (
                <article key={payout._id} className="py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold"><button type="button" disabled={!payout.seller?._id} onClick={() => onProfile?.(payout.seller)} className="hover:text-blue-700 hover:underline disabled:no-underline">{payout.seller?.name || "Seller"}</button> · {payout.provider || "PAYSTACK"} · {payout.status}</p>
                    <p className="font-extrabold">NGN {Number(payout.amount || 0).toLocaleString()}</p>
                  </div>
                  <p className="mt-1 break-all text-xs text-slate-600">Payout reference: {payout.reference}</p>
                  <p className="mt-1 text-xs text-slate-500">Order {payout.order?._id || payout.order || "Unavailable"} · {payout.order?.status || "Unknown"} · {dateLabel(payout.createdAt)}</p>
                  {payout.failureReason && <p className="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{payout.failureReason}</p>}
                  {payout.status === "PENDING_MANUAL" && (
                    <button type="button" disabled={Boolean(payoutSavingId)} onClick={() => recordManualPayout(payout)} className="mt-3 rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">
                      {payoutSavingId === payout._id ? "Recording..." : "Record completed transfer"}
                    </button>
                  )}
                  {payout.status === "SUCCESS" && <p className="mt-2 text-xs text-emerald-700">Recorded by {payout.processedBy?.name || "administrator"} on {dateLabel(payout.processedAt)} · Transfer reference: {payout.externalTransferReference}</p>}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {section === "Content moderation" && (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h4 className="text-lg font-extrabold">Campus content</h4>
              <p className="mt-1 text-sm text-slate-500">Review posts and marketplace listings across your campus. Removed listings are hidden from buyers and cannot be purchased.</p>
            </div>
            <button type="button" onClick={loadModeratedContent} className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold">Refresh</button>
          </div>
          {loading ? (
            <p className="rounded-xl bg-white p-6 text-center text-sm text-slate-500">Loading campus content...</p>
          ) : (
            <>
              <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <h5 className="font-extrabold">Posts</h5>
                {moderationPosts.length === 0 ? (
                  <p className="py-5 text-sm text-slate-500">No posts to review.</p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100">
                    {moderationPosts.map((post) => (
                      <article key={post._id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <p className="text-sm font-bold"><button type="button" disabled={!post.author?._id} onClick={() => onProfile?.(post.author)} className="hover:text-blue-700 hover:underline disabled:no-underline">{post.author?.name || "Student"}</button> · {dateLabel(post.createdAt)}</p>
                          {post.text && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-700">{post.text}</p>}
                          {post.media?.url && (
                            post.media.type === "video"
                              ? <video src={post.media.url} controls className="mt-3 max-h-48 max-w-full rounded-lg bg-black" />
                              : <img src={post.media.url} alt="Post attachment" className="mt-3 max-h-48 max-w-full rounded-lg object-contain" />
                          )}
                        </div>
                        <button type="button" onClick={() => removeModeratedContent("post", post)} className="shrink-0 rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700">Remove post</button>
                      </article>
                    ))}
                  </div>
                )}
              </section>
              <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <h5 className="font-extrabold">Marketplace listings</h5>
                {moderationListings.length === 0 ? (
                  <p className="py-5 text-sm text-slate-500">No listings to review.</p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100">
                    {moderationListings.map((listing) => (
                      <article key={listing._id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="break-words font-bold">{listing.title}</p>
                          <p className="mt-1 text-xs text-slate-500"><button type="button" disabled={!listing.seller?._id} onClick={() => onProfile?.(listing.seller)} className="hover:text-blue-700 hover:underline disabled:no-underline">{listing.seller?.name || "Student"}</button> · ₦{Number(listing.price || 0).toLocaleString()} · {listing.status} · {dateLabel(listing.createdAt)}</p>
                          {listing.moderatedBy?.name && <p className="mt-1 text-xs text-red-700">Removed by {listing.moderatedBy?._id ? <button type="button" onClick={() => onProfile?.(listing.moderatedBy)} className="hover:underline">{listing.moderatedBy.name}</button> : listing.moderatedBy.name}{listing.moderationReason ? `: ${listing.moderationReason}` : ""}</p>}
                        </div>
                        {listing.moderatedAt ? (
                          <span className="shrink-0 rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-600">Removed</span>
                        ) : (
                          <button type="button" onClick={() => removeModeratedContent("listing", listing)} className="shrink-0 rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700">Remove listing</button>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>
              {((postPagination?.totalPages || 1) > 1 || (listingPagination?.totalPages || 1) > 1) && (
                <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-sm">
                  <span className="text-slate-500">
                    Page {contentPage} of {Math.max(postPagination?.totalPages || 1, listingPagination?.totalPages || 1)}
                  </span>
                  <div className="flex gap-2">
                    <button type="button" disabled={contentPage <= 1} onClick={() => setContentPage((page) => page - 1)} className="min-h-10 rounded-lg border border-slate-200 px-3 disabled:opacity-40">Previous</button>
                    <button type="button" disabled={contentPage >= Math.max(postPagination?.totalPages || 1, listingPagination?.totalPages || 1)} onClick={() => setContentPage((page) => page + 1)} className="min-h-10 rounded-lg border border-slate-200 px-3 disabled:opacity-40">Next</button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {section === "Student verification" && (
        <div className="grid gap-5 xl:grid-cols-[minmax(280px,.8fr)_minmax(420px,1.2fr)]">
          <section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Campus queue</p>
                <h4 className="mt-1 text-lg font-extrabold">Student applications</h4>
              </div>
              <label className="text-xs font-bold text-slate-500">
                Status
                <select value={verificationStatusFilter} onChange={(event) => setVerificationStatusFilter(event.target.value)} className="mt-1 block min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800">
                  <option value="pending">Pending review</option>
                  <option value="flagged">Flagged for further review</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="all">All statuses</option>
                </select>
              </label>
            </div>
            {loading ? <p className="py-10 text-center text-sm text-slate-500">Loading applications...</p> :
              verifications.length === 0 ? <p className="py-10 text-center text-sm text-slate-500">No verification applications match this status.</p> :
              <div className="mt-4 max-h-[65vh] space-y-2 overflow-y-auto pr-1">
                {verifications.map((application) => (
                  <button
                    key={application._id}
                    type="button"
                    onClick={() => openVerificationDetail(application)}
                    className={`w-full rounded-2xl border p-4 text-left transition ${
                      verificationDetail?._id === application._id ? "border-blue-300 bg-blue-50" : "border-slate-200 hover:border-blue-200 hover:bg-slate-50"
                    }`}
                  >
                    <p className="font-extrabold">{application.submittedName || application.user?.name || "Student"}</p>
                    <p className="mt-1 text-xs text-slate-500">{application.registrationNumber || "Registration number unavailable"}</p>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">{application.status.replaceAll("_", " ")}</span>
                      <span className="text-[11px] text-slate-400">{dateLabel(application.createdAt)}</span>
                    </div>
                  </button>
                ))}
              </div>}
          </section>

          <section className="min-w-0 rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
            {!verificationDetail ? (
              <div className="grid min-h-80 place-items-center text-center">
                <div>
                  <ShieldCheck size={38} className="mx-auto text-slate-300" />
                  <h4 className="mt-3 font-extrabold">Select an application</h4>
                  <p className="mt-1 text-sm text-slate-500">Student details and the securely delivered document will appear here.</p>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-col gap-3 border-b border-slate-100 pb-5 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Application</p>
                    <h4 className="mt-1 text-xl font-extrabold">{verificationDetail.submittedName || verificationDetail.user?.name}</h4>
                    <p className="mt-1 text-sm text-slate-500">{verificationDetail.registrationNumber}</p>
                  </div>
                  <span className="w-fit rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700">{verificationDetail.status.replaceAll("_", " ")}</span>
                </div>

                {verificationDocumentUrl && (
                  <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
                    <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-xs text-white/70">
                      <span>Secure document preview · expires shortly</span>
                      <a href={verificationDocumentUrl} target="_blank" rel="noreferrer" className="font-bold text-white hover:underline">Open original</a>
                    </div>
                    <img src={verificationDocumentUrl} alt="Submitted student identity document" className="max-h-[420px] w-full object-contain" />
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    ["University", verificationDetail.institution?.name || verificationDetail.institutionName || "Not set"],
                    ["Campus", verificationDetail.institution?.campuses?.find(
                      (campus) => String(campus._id) === String(verificationDetail.campus),
                    )?.name || verificationDetail.campusName || "Campus-specific record"],
                    ["Programme", verificationDetail.programme || "Not set"],
                    ["Department", verificationDetail.department || "Not set"],
                    ["Faculty", verificationDetail.faculty || "Not set"],
                    ["Level", verificationDetail.level || "Not set"],
                    ["Submitted", dateLabel(verificationDetail.createdAt)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-slate-50 p-3">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
                      <p className="mt-1 break-words text-sm font-semibold">{value}</p>
                    </div>
                  ))}
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl border border-slate-200 p-4">
                    <h5 className="font-extrabold">OCR inspection</h5>
                    <p className="mt-1 text-xs text-slate-500">Status: {verificationDetail.inspection?.ocrStatus || "not run"}</p>
                    <dl className="mt-3 space-y-2 text-sm">
                      {Object.entries(verificationDetail.inspection?.extracted || {}).map(([key, value]) => (
                        <div key={key} className="grid grid-cols-[110px_minmax(0,1fr)] gap-2 border-t border-slate-100 pt-2">
                          <dt className="font-semibold text-slate-500">{key}</dt>
                          <dd className="break-words">{String(value || "Not extracted")}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                  <div className="rounded-2xl border border-slate-200 p-4">
                    <h5 className="font-extrabold">QR and official verification</h5>
                    <p className="mt-2 text-sm text-slate-600">QR: {verificationDetail.inspection?.qrStatus || verificationDetail.qrVerification?.status || "not found"}</p>
                    <p className="mt-2 text-sm text-slate-600">Official: {verificationDetail.inspection?.officialStatus || "not configured"}</p>
                    {verificationDetail.qrVerification?.officialEndpoint && <p className="mt-2 break-all text-xs text-slate-400">{verificationDetail.qrVerification.officialEndpoint}</p>}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 p-4">
                  <h5 className="font-extrabold">Barcode inspection</h5>
                  <p className="mt-2 text-sm text-slate-600">Status: {verificationDetail.barcodeInspection?.status || "not found"}</p>
                  {verificationDetail.barcodeInspection?.format && (
                    <p className="mt-1 text-sm text-slate-600">Format: {verificationDetail.barcodeInspection.format}</p>
                  )}
                </div>

                {(verificationDetail.inspection?.findings || []).length > 0 && (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                    <h5 className="font-extrabold text-amber-950">Inspection findings</h5>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900">
                      {verificationDetail.inspection.findings.map((finding, index) => <li key={index}>{finding}</li>)}
                    </ul>
                  </div>
                )}

                <div className="rounded-2xl border border-slate-200 p-4">
                  <h5 className="font-extrabold">Comparison</h5>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {Object.entries(verificationDetail.inspection?.comparisons || {}).map(([field, result]) => (
                      <span key={field} className={`rounded-full px-3 py-1.5 text-xs font-bold ${
                        result === "match" ? "bg-emerald-50 text-emerald-700" :
                        result === "mismatch" ? "bg-red-50 text-red-700" :
                        "bg-amber-50 text-amber-700"
                      }`}>{field}: {result}</span>
                    ))}
                  </div>
                </div>

                <form onSubmit={reviewVerification} className="rounded-2xl border border-slate-200 p-4 sm:p-5">
                  <h5 className="font-extrabold">Record review decision</h5>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <label className="text-sm font-semibold">Decision
                      <select value={verificationReviewStatus} onChange={(event) => setVerificationReviewStatus(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3">
                        <option value="approved">Approve</option>
                        <option value="flagged">Flag for further review</option>
                        <option value="rejected">Reject</option>
                      </select>
                    </label>
                    <label className="text-sm font-semibold">Student-facing reason
                      <input value={verificationReason} onChange={(event) => setVerificationReason(event.target.value)} maxLength={500} placeholder="Required for flag or reject" className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-200 px-3" />
                    </label>
                    <label className="sm:col-span-2 text-sm font-semibold">Private administrator note
                      <textarea value={verificationInternalNote} onChange={(event) => setVerificationInternalNote(event.target.value)} maxLength={2000} rows={3} placeholder="Internal findings or follow-up actions" className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-3" />
                    </label>
                  </div>
                  <button type="submit" disabled={verificationSaving} className="mt-4 min-h-11 rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50">
                    {verificationSaving ? "Recording..." : "Save decision"}
                  </button>
                </form>

                {(verificationDetail.history || []).length > 0 && (
                  <div className="rounded-2xl border border-slate-200 p-4">
                    <h5 className="font-extrabold">Decision history</h5>
                    <div className="mt-3 space-y-3">
                      {[...verificationDetail.history].reverse().map((item, index) => (
                        <div key={`${item.at}-${index}`} className="border-l-2 border-slate-200 pl-3">
                          <p className="text-sm font-bold">{String(item.status).replaceAll("_", " ")}</p>
                          {item.reason && <p className="mt-1 text-xs text-slate-600">{item.reason}</p>}
                          <p className="mt-1 text-[11px] text-slate-400">{item.reviewedBy?.name ? `By ${item.reviewedBy.name} · ` : ""}{dateLabel(item.at)}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {(verificationDetail.internalNotes || []).length > 0 && (
                  <div className="rounded-2xl border border-slate-200 p-4">
                    <h5 className="font-extrabold">Private administrator notes</h5>
                    <div className="mt-3 space-y-3">
                      {[...verificationDetail.internalNotes].reverse().map((item, index) => (
                        <div key={`${item.createdAt}-${index}`} className="rounded-xl bg-slate-50 p-3">
                          <p className="whitespace-pre-wrap text-sm text-slate-700">{item.note}</p>
                          <p className="mt-2 text-[11px] text-slate-400">
                            {item.createdBy?.name ? `By ${item.createdBy.name} · ` : ""}{dateLabel(item.createdAt)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {section === "Campus News" && (
        <div className="space-y-5">
          <form onSubmit={saveNews} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-3">
              <h4 className="text-lg font-extrabold">{editingNewsId ? "Edit campus news" : "Create campus news"}</h4>
              {editingNewsId && <button type="button" onClick={resetNewsForm} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">Cancel</button>}
            </div>
            <label className="block text-sm font-semibold">Title *
              <input required maxLength={160} value={newsForm.title} onChange={(event) => setNewsForm((current) => ({ ...current, title: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal" />
            </label>
            <label className="block text-sm font-semibold">Content *
              <textarea required maxLength={10000} rows={5} value={newsForm.content} onChange={(event) => setNewsForm((current) => ({ ...current, content: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal" />
            </label>
            <label className="block text-sm font-semibold">Category
              <select value={newsForm.category} onChange={(event) => setNewsForm((current) => ({ ...current, category: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal">
                {newsCategories.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
            </label>
            <label className="block text-sm font-semibold">Featured image
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => {
                  const file = event.target.files?.[0] || null;
                  setNewsImageFile(file);
                  setNewsImagePreview(file ? URL.createObjectURL(file) : newsForm.image || "");
                }}
                className="mt-1.5 block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:font-semibold file:text-blue-700"
              />
              <span className="mt-1 block text-xs font-normal text-slate-500">JPG, PNG, or WebP up to 10 MB.</span>
            </label>
            {newsImagePreview && (
              <div>
                <p className="mb-2 text-xs font-bold text-slate-500">Image preview</p>
                <img src={newsImagePreview} alt="News preview" className="max-h-64 w-full rounded-xl border border-slate-200 object-contain" />
              </div>
            )}
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={newsForm.isPublished} onChange={(event) => setNewsForm((current) => ({ ...current, isPublished: event.target.checked }))} className="accent-blue-700" />
              Published to students
            </label>
            <button type="submit" disabled={savingNews} className="rounded-xl bg-blue-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{savingNews ? "Saving..." : editingNewsId ? "Save changes" : "Publish news"}</button>
          </form>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h4 className="font-extrabold">News records</h4>
              <button type="button" onClick={loadNews} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">Refresh</button>
            </div>
            {loading ? <p className="py-8 text-center text-sm text-slate-500">Loading news...</p> : news.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">No campus news records.</p> : (
              <div className="mt-3 divide-y divide-slate-100">
                {news.map((item) => (
                  <article key={item._id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div><p className="font-bold">{item.title}</p><p className="mt-1 text-xs text-slate-500">{item.isPublished ? "Published" : "Draft"} · {dateLabel(item.createdAt)}</p></div>
                    <div className="flex gap-2"><button type="button" onClick={() => editNews(item)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold">Edit</button><button type="button" onClick={() => deleteNews(item)} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700">Delete</button></div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {section === "Broadcast notifications" && <AdminBroadcasts />}

      {section === "Reports" && (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div><h4 className="text-lg font-extrabold">Reports and moderation</h4><p className="mt-1 text-sm text-slate-500">Review messaging, post, and VibeCheck reports for your campus.</p></div>
            <button type="button" onClick={loadReports} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold">Refresh</button>
          </div>
          {loading ? <p className="rounded-xl bg-white p-6 text-center text-sm text-slate-500">Loading reports...</p> : (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h5 className="font-extrabold">Post reports ({postReports.length})</h5>
                {postReports.length === 0 ? <p className="py-5 text-sm text-slate-500">No open post reports.</p> : postReports.map((report) => (
                  <article key={report._id} className="mt-4 rounded-xl border border-slate-100 p-4">
                    <p className="font-bold">{report.reason} · {report.post?.author?._id ? <button type="button" onClick={() => onProfile?.(report.post.author)} className="hover:text-blue-700 hover:underline">{report.post.author.name}</button> : report.post?.author?.name || "Student post"}</p>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{report.post?.text || "Post with media"}</p>
                    {report.details && <p className="mt-2 text-sm text-slate-600">{report.details}</p>}
                    <p className="mt-2 text-xs text-slate-500">Reported by {report.reporter?._id ? <button type="button" onClick={() => onProfile?.(report.reporter)} className="hover:text-blue-700 hover:underline">{report.reporter.name}</button> : report.reporter?.name || "student"} · {dateLabel(report.createdAt)}</p>
                    <div className="mt-3 flex gap-2">
                      <button type="button" onClick={() => reviewPostReport(report._id, "REVIEWED")} className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white">Mark reviewed</button>
                      <button type="button" onClick={() => reviewPostReport(report._id, "DISMISSED")} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold">Dismiss</button>
                    </div>
                  </article>
                ))}
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h5 className="font-extrabold">Messaging reports ({reports.length})</h5>
                {reports.length === 0 ? <p className="py-5 text-sm text-slate-500">No reported conversations.</p> : reports.map((report) => (
                  <article key={report._id} className="mt-4 rounded-xl border border-slate-100 p-4">
                    <p className="font-bold">{report.participants?.length ? report.participants.map((participant, index) => (
                      <span key={participant._id || participant.id || index}>
                        {index > 0 ? " and " : ""}
                        {participant._id || participant.id
                          ? <button type="button" onClick={() => onProfile?.(participant)} className="hover:text-blue-700 hover:underline">{participant.name}</button>
                          : participant.name}
                      </span>
                    )) : "Conversation participants"}</p>
                    <p className="mt-1 text-sm text-slate-600">{report.reportReason || "No report details provided."}</p>
                    {report.lastMessage?.message && <p className="mt-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">Last message: {report.lastMessage.message}</p>}
                    <p className="mt-2 text-xs text-slate-500">Reported by {report.reportedBy?._id ? <button type="button" onClick={() => onProfile?.(report.reportedBy)} className="hover:text-blue-700 hover:underline">{report.reportedBy.name}</button> : report.reportedBy?.name || "participant"} · {report.moderationStatus || "OPEN"} · {dateLabel(report.updatedAt)}</p>
                    {report.moderationStatus !== "RESOLVED" && report.moderationStatus !== "DISMISSED" && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" onClick={() => reviewMessageReport(report, "REVIEWED")} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold">Mark reviewed</button>
                        <button type="button" onClick={() => reviewMessageReport(report, "RESOLVED")} className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white">Resolve</button>
                        <button type="button" onClick={() => reviewMessageReport(report, "DISMISSED")} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold">Dismiss</button>
                      </div>
                    )}
                    {report.moderationNote && <p className="mt-2 text-xs text-slate-500">Admin note: {report.moderationNote}</p>}
                  </article>
                ))}
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h5 className="font-extrabold">VibeCheck reports ({vibeReports.length})</h5>
                {vibeReports.length === 0 ? <p className="py-5 text-sm text-slate-500">No open VibeCheck reports.</p> : vibeReports.map((report) => (
                  <article key={report._id} className="mt-4 rounded-xl border border-slate-100 p-4">
                    <p className="font-bold">{report.reason} · {report.reportedUser?._id ? <button type="button" onClick={() => onProfile?.(report.reportedUser)} className="hover:text-blue-700 hover:underline">{report.reportedUser.name}</button> : report.reportedUser?.name || "Reported profile"}</p>
                    <p className="mt-1 text-sm text-slate-600">{report.details || "No additional details."}</p>
                    <p className="mt-2 text-xs text-slate-500">Reported by {report.reporter?._id ? <button type="button" onClick={() => onProfile?.(report.reporter)} className="hover:text-blue-700 hover:underline">{report.reporter.name}</button> : report.reporter?.name || "student"} · {dateLabel(report.createdAt)}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {["REVIEWED", "ACTIONED", "DISMISSED"].map((status) => (
                        <button key={status} type="button" onClick={() => reviewVibeReport(report._id, status)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold">{status}</button>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export default AdminDashboard;
