export const OTHER_INSTITUTION_LABEL = "Other — Enter university name";
export const OTHER_CAMPUS_LABEL = "Other — Enter campus name";

const normalize = (value) => String(value || "").trim().toLocaleLowerCase();

export function resolveInstitutionInput(institutions, value) {
  const name = String(value || "").trim();
  if (name === OTHER_INSTITUTION_LABEL) {
    return { institution: "", institutionName: "" };
  }
  const match = institutions.find((institution) => normalize(institution.name) === normalize(name));
  return {
    institution: match?._id || "",
    institutionName: match?.name || name,
  };
}

export function resolveCampusInput(institution, value) {
  const name = String(value || "").trim();
  if (name === OTHER_CAMPUS_LABEL) {
    return { campus: "", campusName: "" };
  }
  const match = institution?.campuses?.find((campus) => normalize(campus.name) === normalize(name));
  return {
    campus: match?._id || "",
    campusName: match?.name || name,
  };
}
