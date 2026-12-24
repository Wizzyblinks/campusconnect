export const verificationReviewStatuses = [
  "approved",
  "flagged",
  "rejected",
  "manual_review",
  "clarification_required",
  "revoked",
];

export const verificationReviewRequiresReason = (status) =>
  ["flagged", "rejected", "clarification_required", "revoked"].includes(status);

export const applyVerificationDecision = ({
  verification,
  status,
  reason,
  internalNote,
  reviewedBy,
  at = new Date(),
}) => {
  verification.status = status;
  verification.reviewedBy = reviewedBy;
  verification.reviewedAt = at;

  if (String(internalNote || "").trim()) {
    verification.internalNotes.push({
      note: String(internalNote).trim().slice(0, 2000),
      createdBy: reviewedBy,
      createdAt: at,
    });
  }

  const reviewReason = verificationReviewRequiresReason(status)
    ? String(reason || "Further administrator review required").slice(0, 500)
    : "";
  verification.history.push({
    status,
    reason: reviewReason,
    reviewedBy,
    internalNote: String(internalNote || "").slice(0, 2000),
    at,
  });

  if (["flagged", "rejected", "clarification_required", "revoked"].includes(status)) {
    verification.rejectionReason = reviewReason;
  } else if (status === "approved") {
    verification.rejectionReason = "";
  }

  const retentionDays = status === "approved" ? 365 : status === "clarification_required" ? 90 : 180;
  verification.documentRetainUntil = new Date(at.getTime() + retentionDays * 24 * 60 * 60 * 1000);

  if (status === "approved") return { isVerifiedStudent: true };
  if (["flagged", "rejected", "revoked"].includes(status)) {
    return { isVerifiedStudent: false };
  }
  return null;
};
