import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  GraduationCap,
  Image as ImageIcon,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { apiRequest } from "./services/api.js";
import {
  OTHER_CAMPUS_LABEL,
  OTHER_INSTITUTION_LABEL,
  resolveCampusInput,
  resolveInstitutionInput,
} from "./services/institutionSelection.js";

const emptyForm = {
  institution: "",
  campus: "",
  institutionName: "",
  campusName: "",
  submittedName: "",
  registrationNumber: "",
  programme: "",
  department: "",
  faculty: "",
  level: "",
  documentType: "student_id",
};

const statusCopy = {
  pending: ["Pending review", "Your application is waiting in the verification queue.", "amber"],
  manual_review: ["Under review", "An administrator is reviewing your application.", "amber"],
  flagged: ["Further review required", "An administrator is investigating your application. Your Campus Connect access is unaffected.", "amber"],
  clarification_required: ["Clarification needed", "Please correct the requested information and resubmit.", "rose"],
  rejected: ["Not approved", "Your application was not approved. Review the feedback and make a correction.", "rose"],
  approved: ["Verified", "Your student identity is verified.", "emerald"],
  revoked: ["Verification revoked", "A previous verification was revoked. Resubmit only if the record is accurate.", "rose"],
};

export default function StudentVerification({ user, onSupport }) {
  const [institutions, setInstitutions] = useState([]);
  const [verification, setVerification] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const fileInput = useRef(null);

  const selectedInstitution = institutions.find((item) => item._id === form.institution);
  const campuses = selectedInstitution?.campuses || [];

  const canSubmit = useMemo(() => {
    if (!verification) return true;
    return ["rejected", "clarification_required", "revoked"].includes(verification.status);
  }, [verification]);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest("/api/institutions"),
      apiRequest("/api/verification/status"),
    ]).then(([institutionData, verificationData]) => {
      if (!active) return;
      const nextInstitutions = Array.isArray(institutionData.institutions) ? institutionData.institutions : [];
      setInstitutions(nextInstitutions);
      const nextVerification = verificationData.verification || null;
      setVerification(nextVerification);
      const institutionId = String(nextVerification?.institution?._id || nextVerification?.institution || user.institution?._id || user.institution || "");
      const campusId = String(nextVerification?.campus || user.campus?._id || user.campus || "");
      const selectedInstitution = nextInstitutions.find((item) => item._id === institutionId);
      const institutionName = nextVerification?.institutionName ||
        nextVerification?.institution?.name ||
        selectedInstitution?.name ||
        user.institution?.name ||
        "";
      const campusName = nextVerification?.campusName ||
        selectedInstitution?.campuses?.find((item) => item._id === campusId)?.name ||
        user.campus?.name ||
        "";
      setForm((current) => ({
        ...current,
        institution: institutionId,
        campus: campusId,
        institutionName,
        campusName,
        submittedName: nextVerification?.submittedName || user.name || "",
        registrationNumber: nextVerification?.registrationNumber || "",
        programme: nextVerification?.programme || "",
        department: nextVerification?.department || user.profile?.department || "",
        faculty: nextVerification?.faculty || "",
        level: nextVerification?.level || user.profile?.level || "",
        documentType: nextVerification?.documentType || "student_id",
      }));
    }).catch((requestError) => {
      if (active) setError(requestError.message || "Could not load verification details.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [user]);

  useEffect(() => () => {
    if (preview.startsWith("blob:")) URL.revokeObjectURL(preview);
  }, [preview]);

  function updateField(event) {
    const { name, value } = event.target;
    if (name === "institutionName") {
      const resolved = resolveInstitutionInput(institutions, value);
      setForm((current) => ({
        ...current,
        ...resolved,
        campus: "",
        campusName: "",
      }));
      return;
    }
    if (name === "campusName") {
      setForm((current) => ({
        ...current,
        ...resolveCampusInput(selectedInstitution, value),
      }));
      return;
    }
    setForm((current) => ({
      ...current,
      [name]: value,
    }));
  }

  function chooseFile(event) {
    const nextFile = event.target.files?.[0] || null;
    setError("");
    setNotice("");
    if (!nextFile) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(nextFile.type)) {
      setError("Choose a JPEG, PNG, or WebP student identity card.");
      event.target.value = "";
      return;
    }
    if (nextFile.size > 5 * 1024 * 1024) {
      setError("The student identity document must be 5 MB or smaller.");
      event.target.value = "";
      return;
    }
    if (preview.startsWith("blob:")) URL.revokeObjectURL(preview);
    setFile(nextFile);
    setPreview(URL.createObjectURL(nextFile));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!file) {
      setError("Upload a clear photograph or scan of your student identity card.");
      return;
    }
    setSubmitting(true);
    try {
      const formData = new FormData();
      for (const [key, value] of Object.entries(form)) formData.append(key, value);
      formData.append("document", file);
      const data = await apiRequest("/api/verification", {
        method: "POST",
        body: formData,
      });
      setVerification(data.verification);
      setFile(null);
      setPreview("");
      if (fileInput.current) fileInput.current.value = "";
      setNotice("Your student ID was submitted successfully and is awaiting administrator review.");
    } catch (requestError) {
      setError(requestError.message || "Could not submit verification.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <section className="grid min-h-[420px] place-items-center rounded-3xl border border-slate-200 bg-white p-8">
        <div className="text-center text-sm text-slate-500">
          <RefreshCw className="mx-auto mb-3 animate-spin text-blue-700" size={24} />
          Loading student verification...
        </div>
      </section>
    );
  }

  const status = verification ? statusCopy[verification.status] : null;

  return (
    <section className="cc-verification space-y-5">
      <div className="overflow-hidden rounded-3xl bg-slate-950 p-5 text-white sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-xl">
            <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em]">
              <ShieldCheck size={15} /> Student identity
            </p>
            <h2 className="text-2xl font-extrabold sm:text-3xl">Verify your place on campus</h2>
            <p className="mt-3 text-sm leading-6 text-slate-300">
              Submit a clear student card. An administrator will compare the details securely before approval.
            </p>
          </div>
          <div className="hidden h-24 w-24 shrink-0 place-items-center rounded-[2rem] border border-white/10 bg-white/10 sm:grid">
            <GraduationCap size={44} />
          </div>
        </div>
      </div>

      {status && (
        <div className={`rounded-2xl border p-5 ${
          status[2] === "emerald" ? "border-emerald-200 bg-emerald-50" :
          status[2] === "rose" ? "border-rose-200 bg-rose-50" :
          "border-amber-200 bg-amber-50"
        }`}>
          <div className="flex items-start gap-3">
            {status[2] === "emerald" ? <CheckCircle2 className="mt-0.5 text-emerald-700" size={22} /> :
             status[2] === "rose" ? <AlertCircle className="mt-0.5 text-rose-700" size={22} /> :
             <Clock3 className="mt-0.5 text-amber-700" size={22} />}
            <div>
              <p className="font-extrabold">{status[0]}</p>
              <p className="mt-1 text-sm leading-6 opacity-80">{status[1]}</p>
              {verification.rejectionReason && (
                <p className="mt-3 rounded-xl bg-white/70 p-3 text-sm font-semibold">
                  Administrator feedback: {verification.rejectionReason}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}

      {verification?.status === "approved" ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center">
          <ShieldCheck className="mx-auto text-emerald-700" size={38} />
          <h3 className="mt-3 text-xl font-extrabold">You are verified</h3>
          <p className="mt-2 text-sm text-slate-500">Your verification is active across Campus Connect.</p>
        </div>
      ) : canSubmit ? (
        <form onSubmit={handleSubmit} className="grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(280px,.95fr)]">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7">
            <div className="mb-5">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Application details</p>
              <h3 className="mt-1 text-xl font-extrabold">Tell us about your student record</h3>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-semibold">
                University
                <input
                  name="institutionName"
                  required
                  maxLength={160}
                  list="student-verification-institutions"
                  value={form.institutionName}
                  onChange={updateField}
                  autoComplete="off"
                  placeholder="Search or type your university"
                  aria-describedby="student-verification-institution-help"
                  className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-200 px-3"
                />
                <datalist id="student-verification-institutions">
                  {institutions.map((institution) => <option key={institution._id} value={institution.name} />)}
                  <option value={OTHER_INSTITUTION_LABEL} />
                </datalist>
                <span id="student-verification-institution-help" className="mt-1 block text-xs font-normal text-slate-500">
                  Choose a listed university or type its name. Listed choices keep their directory record.
                </span>
              </label>
              <label className="block text-sm font-semibold">
                Campus
                <input
                  name="campusName"
                  required
                  maxLength={160}
                  list="student-verification-campuses"
                  value={form.campusName}
                  onChange={updateField}
                  autoComplete="off"
                  placeholder="Search or type your campus"
                  aria-describedby="student-verification-campus-help"
                  className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-200 px-3"
                />
                <datalist id="student-verification-campuses">
                  {campuses.map((campus) => <option key={campus._id} value={campus.name} />)}
                  <option value={OTHER_CAMPUS_LABEL} />
                </datalist>
                <span id="student-verification-campus-help" className="mt-1 block text-xs font-normal text-slate-500">
                  Select a campus for the chosen university or type another campus name.
                </span>
              </label>
              <label className="sm:col-span-2 block text-sm font-semibold">
                Full name on card
                <input name="submittedName" required minLength={2} maxLength={80} value={form.submittedName} onChange={updateField} className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-200 px-3" />
              </label>
              <label className="block text-sm font-semibold">
                Registration / matriculation number
                <input name="registrationNumber" required maxLength={100} value={form.registrationNumber} onChange={updateField} className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-200 px-3" />
              </label>
              <label className="block text-sm font-semibold">
                Programme
                <input name="programme" required maxLength={160} value={form.programme} onChange={updateField} placeholder="e.g. B.Sc. Computer Science" className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-200 px-3" />
              </label>
              <label className="block text-sm font-semibold">
                Department
                <input name="department" required maxLength={160} value={form.department} onChange={updateField} className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-200 px-3" />
              </label>
              <label className="block text-sm font-semibold">
                Faculty
                <input name="faculty" required maxLength={160} value={form.faculty} onChange={updateField} className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-200 px-3" />
              </label>
              <label className="block text-sm font-semibold">
                Level
                <input name="level" required maxLength={40} value={form.level} onChange={updateField} placeholder="100–500 or Graduate" className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-200 px-3" />
              </label>
              <label className="block text-sm font-semibold">
                Document type
                <select name="documentType" value={form.documentType} onChange={updateField} className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3">
                  <option value="student_id">Student identity card</option>
                  <option value="admission_letter">Admission letter</option>
                  <option value="school_fee_receipt">School fee receipt</option>
                </select>
              </label>
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Identity document</p>
            <h3 className="mt-1 text-xl font-extrabold">Upload a clear copy</h3>
            <label className="mt-5 grid min-h-52 cursor-pointer place-items-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-5 text-center transition hover:border-blue-400 hover:bg-blue-50/40">
              {preview ? (
                <img src={preview} alt="Student identity document preview" className="max-h-72 w-full rounded-xl object-contain" />
              ) : (
                <span>
                  <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-blue-700 shadow-sm"><Upload size={22} /></span>
                  <span className="mt-3 block text-sm font-bold">Choose document image</span>
                  <span className="mt-1 block text-xs text-slate-500">JPEG, PNG or WebP · 5 MB maximum</span>
                </span>
              )}
              <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseFile} className="sr-only" />
            </label>
            {file && (
              <div className="mt-3 flex items-center gap-3 rounded-xl border border-slate-200 p-3">
                <ImageIcon size={18} className="shrink-0 text-blue-700" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{file.name}</p>
                  <p className="text-xs text-slate-500">{Math.max(1, Math.round(file.size / 1024))} KB</p>
                </div>
                <button type="button" onClick={() => { setFile(null); setPreview(""); if (fileInput.current) fileInput.current.value = ""; }} aria-label="Remove uploaded document" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
              </div>
            )}
            <button type="submit" disabled={submitting} className="mt-5 min-h-12 w-full rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
              {submitting ? "Submitting securely..." : verification ? "Submit corrected application" : "Submit for review"}
            </button>
            {onSupport && <button type="button" onClick={onSupport} className="mt-3 w-full text-sm font-semibold text-slate-500 hover:text-blue-700">Need help with verification?</button>}
          </div>
        </form>
      ) : (
        <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center">
          <Clock3 className="mx-auto text-amber-700" size={36} />
          <h3 className="mt-3 text-xl font-extrabold">Your application is active</h3>
          <p className="mt-2 text-sm text-slate-500">Resubmission is available only after rejection or a clarification request.</p>
        </div>
      )}
    </section>
  );
}
