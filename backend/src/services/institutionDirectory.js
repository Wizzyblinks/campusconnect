import nucDirectory from "../data/nucUniversities.json" with { type: "json" };

export const NUC_UNIVERSITY_COUNT = 355;

const normalizeName = (value) => String(value || "")
  .normalize("NFC")
  .trim()
  .replace(/\s+/g, " ")
  .toLocaleLowerCase("en");

const nucInstitutionId = (nucId) => `nuc:${nucId}`;
const nucCampusId = (nucId) => `nuc-campus:${nucId}:main`;

function toPlainInstitution(institution) {
  const plain = typeof institution.toObject === "function"
    ? institution.toObject()
    : { ...institution };
  plain._id = String(plain._id);
  plain.campuses = (plain.campuses || [])
    .filter((campus) => campus.active !== false)
    .map((campus) => ({
      ...campus,
      _id: campus._id == null ? "" : String(campus._id),
    }));
  return plain;
}

function hasUniversityIdentity(institution, university) {
  const idMatches = String(institution.nucId || "") === String(university.nucId);
  const aliases = new Set(
    [university.name, ...(university.legacyNames || [])].map(normalizeName),
  );
  const nameMatches = [institution.name, institution.shortName]
    .some((name) => aliases.has(normalizeName(name)));
  return nameMatches || idMatches;
}

function matchesUniversity(institution, university) {
  if (!hasUniversityIdentity(institution, university)) return false;
  if (
    institution.nucId &&
    String(institution.nucId) !== String(university.nucId)
  ) return false;
  const acceptedStates = [university.state, university.sourceState]
    .filter(Boolean)
    .map(normalizeName);
  if (institution.state && !acceptedStates.includes(normalizeName(institution.state))) {
    return false;
  }
  return !institution.type || institution.type === university.type;
}

export function serializeInstitutionDirectory(institutions) {
  const usedInstitutionIds = new Set();
  const listedNucInstitutions = nucDirectory.universities.map((university) => {
    const identityCandidates = institutions.filter((institution) =>
      hasUniversityIdentity(institution, university),
    );
    const candidates = identityCandidates.filter((institution) =>
      matchesUniversity(institution, university),
    );
    const existing = identityCandidates.length === 1 && candidates.length === 1 &&
      !usedInstitutionIds.has(String(candidates[0]._id))
      ? candidates[0]
      : null;

    if (existing) usedInstitutionIds.add(String(existing._id));
    else {
      identityCandidates.forEach((institution) => {
        usedInstitutionIds.add(String(institution._id));
      });
    }
    const campuses = existing
      ? toPlainInstitution(existing).campuses
      : [];
    if (!campuses.some((campus) => normalizeName(campus.name) === "main campus")) {
      campuses.unshift({
        _id: nucCampusId(university.nucId),
        name: "Main Campus",
        active: true,
      });
    }

    return {
      ...(existing ? toPlainInstitution(existing) : {}),
      _id: existing ? String(existing._id) : nucInstitutionId(university.nucId),
      name: university.name,
      nucId: String(university.nucId),
      state: university.state,
      type: university.type,
      campuses,
    };
  });

  const customInstitutions = institutions
    .filter((institution) => !usedInstitutionIds.has(String(institution._id)))
    .map(toPlainInstitution);

  return { institutions: [...listedNucInstitutions, ...customInstitutions] };
}

export const isNucRegistrationInstitutionId = (institutionId) =>
  /^nuc:\d+$/.test(String(institutionId || ""));

export const isNucRegistrationCampusId = (campusId, nucId) =>
  String(campusId) === nucCampusId(nucId);
