const OTHER_INSTITUTION_LABEL = "Other — Enter university name";
const OTHER_CAMPUS_LABEL = "Other — Enter campus name";

const normalize = (value) => String(value || "").trim().toLocaleLowerCase();

export class VerificationPlaceError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function resolveVerificationPlace({
  institution,
  campusId,
  institutionName,
  campusName,
}) {
  const requestedInstitutionName = String(institutionName || "").trim();
  const requestedCampusName = String(campusName || "").trim();

  if (requestedInstitutionName === OTHER_INSTITUTION_LABEL ||
      requestedCampusName === OTHER_CAMPUS_LABEL) {
    throw new VerificationPlaceError("Enter the university and campus names.");
  }
  if (requestedInstitutionName.length > 160 || requestedCampusName.length > 160) {
    throw new VerificationPlaceError("University and campus names must be 160 characters or fewer.");
  }

  if (institution) {
    if (!institution.active) {
      throw new VerificationPlaceError("The selected university is no longer active.", 404);
    }

    const campuses = institution.campuses || [];
    let selectedCampus = campusId
      ? campuses.find((item) => String(item._id) === String(campusId))
      : campuses.find((item) => normalize(item.name) === normalize(requestedCampusName));

    if (campusId && (!selectedCampus || selectedCampus.active === false)) {
      throw new VerificationPlaceError("Select an active campus belonging to this university.");
    }
    if (!campusId && selectedCampus?.active === false) {
      throw new VerificationPlaceError("The selected campus is no longer active.");
    }
    if (!requestedCampusName && !selectedCampus) {
      throw new VerificationPlaceError("Campus is required.");
    }

    return {
      institution: institution._id,
      campus: selectedCampus?._id || null,
      institutionName: institution.name,
      campusName: selectedCampus?.name || requestedCampusName,
    };
  }

  if (campusId) {
    throw new VerificationPlaceError("Choose a campus from the selected university or enter its name.");
  }
  if (!requestedInstitutionName || !requestedCampusName) {
    throw new VerificationPlaceError("University and campus are required.");
  }

  return {
    institution: null,
    campus: null,
    institutionName: requestedInstitutionName,
    campusName: requestedCampusName,
  };
}
