import nucDirectory from "../../../backend/src/data/nucUniversities.json" with { type: "json" };

const normalizeName = (value) => String(value || "")
  .normalize("NFC")
  .trim()
  .replace(/\s+/g, " ")
  .toLocaleLowerCase("en");

const fallbackInstitutionId = (nucId) => `nuc:${nucId}`;
const fallbackCampusId = (nucId) => `nuc-campus:${nucId}:main`;

function isValidInstitution(institution) {
  return institution &&
    typeof institution._id === "string" &&
    typeof institution.name === "string" &&
    Array.isArray(institution.campuses);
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

export function buildRegistrationInstitutionDirectory(databaseInstitutions = []) {
  const records = databaseInstitutions.filter(isValidInstitution);
  const usedInstitutionIds = new Set();
  const universities = nucDirectory.universities.map((university) => {
    const identityCandidates = records.filter((institution) =>
      hasUniversityIdentity(institution, university),
    );
    const candidates = identityCandidates.filter((institution) =>
      matchesUniversity(institution, university),
    );
    const existing = identityCandidates.length === 1 && candidates.length === 1 &&
      !usedInstitutionIds.has(candidates[0]._id)
      ? candidates[0]
      : null;
    if (existing) usedInstitutionIds.add(existing._id);
    else {
      identityCandidates.forEach((institution) => usedInstitutionIds.add(institution._id));
    }

    const campuses = (existing?.campuses || [])
      .filter((campus) => campus && typeof campus.name === "string" && campus.active !== false);
    if (!campuses.some((campus) => normalizeName(campus.name) === "main campus")) {
      campuses.unshift({
        _id: fallbackCampusId(university.nucId),
        name: "Main Campus",
        active: true,
      });
    }

    return {
      ...(existing || {}),
      _id: existing?._id || fallbackInstitutionId(university.nucId),
      name: university.name,
      nucId: String(university.nucId),
      state: university.state,
      type: university.type,
      campuses,
    };
  });

  const customInstitutions = records.filter(
    (institution) => !usedInstitutionIds.has(institution._id),
  );
  return [...universities, ...customInstitutions];
}

export async function loadInstitutionDirectory(request) {
  try {
    const response = await request("/api/institutions", {
      method: "GET",
      timeoutMs: 5_000,
    });
    if (!response || !Array.isArray(response.institutions)) {
      throw new Error("The directory response was invalid.");
    }
    return {
      institutions: buildRegistrationInstitutionDirectory(response.institutions),
      usedFallback: false,
    };
  } catch {
    return {
      institutions: buildRegistrationInstitutionDirectory(),
      usedFallback: true,
    };
  }
}

export function searchInstitutions(institutions, searchTerm) {
  const query = String(searchTerm || "").trim().toLowerCase();
  if (!query) return institutions;

  return institutions.filter((institution) =>
    institution.name.toLowerCase().includes(query),
  );
}

export function getAvailableCampuses(institutions, institutionId) {
  return institutions.find((institution) => institution._id === institutionId)?.campuses || [];
}

export function getInstitutionRegistrationPayload(form) {
  return {
    institution: form.institution,
    campus: form.campus,
  };
}
