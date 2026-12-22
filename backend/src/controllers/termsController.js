import {
  CURRENT_TERMS_VERSION,
  CURRENT_TERMS_LAST_UPDATED,
  hasAcceptedCurrentTerms,
} from "../config/terms.js";
import User from "../models/User.js";
import {
  getTermsLoginUrl,
  sendTermsDeclinedEmail,
} from "../services/emailService.js";

export const getTermsVersion = (req, res) =>
  res.json({
    requiredTermsVersion: CURRENT_TERMS_VERSION,
    lastUpdated: CURRENT_TERMS_LAST_UPDATED,
  });

export const acceptTerms = async (req, res) => {
  const { accepted, version } = req.body || {};

  if (accepted !== true) {
    return res.status(400).json({
      message: "Explicitly accept the Terms and Conditions to continue.",
    });
  }

  if (version !== CURRENT_TERMS_VERSION) {
    return res.status(409).json({
      code: "TERMS_VERSION_CHANGED",
      message: "The Terms and Conditions have changed. Review the current version and try again.",
      requiredTermsVersion: CURRENT_TERMS_VERSION,
    });
  }

  const acceptances = Array.isArray(req.user.termsAcceptances)
    ? req.user.termsAcceptances
    : [];
  const currentAcceptance = acceptances.find(
    (acceptance) =>
      acceptance.version === CURRENT_TERMS_VERSION && acceptance.acceptedAt,
  );

  if (currentAcceptance) {
    return res.json({
      termsAcceptance: currentAcceptance,
      termsAcceptances: acceptances,
      requiredTermsVersion: CURRENT_TERMS_VERSION,
    });
  }

  const acceptance = {
    version: CURRENT_TERMS_VERSION,
    acceptedAt: new Date(),
  };

  try {
    const tokenVersion = req.user.tokenVersion || 0;
    const sessionFilter = {
      _id: req.user._id,
      ...(tokenVersion === 0
        ? { $or: [{ tokenVersion: 0 }, { tokenVersion: { $exists: false } }] }
        : { tokenVersion }),
    };
    const updatedUser = await User.findOneAndUpdate(
      {
        ...sessionFilter,
        termsAcceptances: {
          $not: {
            $elemMatch: {
              version: CURRENT_TERMS_VERSION,
              acceptedAt: { $exists: true, $ne: null },
            },
          },
        },
      },
      { $push: { termsAcceptances: acceptance } },
      { new: true, runValidators: true, projection: { termsAcceptances: 1 } },
    );
    const persistedUser = updatedUser || await User.findOne(
      sessionFilter,
      { termsAcceptances: 1 },
    );

    if (!persistedUser) {
      return res.status(401).json({
        message: "Session expired. Please log in again.",
      });
    }

    const persistedAcceptances = Array.isArray(persistedUser.termsAcceptances)
      ? persistedUser.termsAcceptances
      : [];
    const persistedAcceptance = persistedAcceptances.find(
      (entry) =>
        entry.version === CURRENT_TERMS_VERSION && entry.acceptedAt,
    );

    if (!persistedAcceptance) {
      throw new Error("The current Terms acceptance was not persisted.");
    }

    req.user.termsAcceptances = persistedAcceptances;
    return res.json({
      termsAcceptance: persistedAcceptance,
      termsAcceptances: persistedAcceptances,
      requiredTermsVersion: CURRENT_TERMS_VERSION,
    });
  } catch (error) {
    console.error("Terms acceptance could not be saved:", error.message);
    return res.status(500).json({
      message: "Your acceptance could not be saved. Please try again.",
    });
  }
};

export const declineTerms = async (req, res) => {
  try {
    if (hasAcceptedCurrentTerms(req.user.termsAcceptances)) {
      return res.status(409).json({
        message: "You have already accepted the current Terms and Conditions.",
      });
    }

    const result = await User.updateOne(
      { _id: req.user._id, tokenVersion: req.user.tokenVersion || 0 },
      { $inc: { tokenVersion: 1 } },
    );
    if (result.modifiedCount !== 1) {
      return res.status(401).json({
        message: "This session has already been signed out. Please log in again.",
      });
    }

    try {
      await sendTermsDeclinedEmail({
        to: req.user.email,
        loginUrl: getTermsLoginUrl(),
        termsVersion: CURRENT_TERMS_VERSION,
      });
      return res.json({
        message: "You have been signed out. A Terms review link was emailed to your registered address.",
        emailSent: true,
      });
    } catch {
      return res.json({
        message: "You have been signed out. Email delivery could not be confirmed; log in to review the current Terms.",
        emailSent: false,
      });
    }
  } catch (error) {
    console.error("Terms decline could not revoke the session:", error.message);
    return res.status(500).json({
      message: "We couldn't securely end your session. Please try again.",
    });
  }
};
