import {
  analyzeNucUniversityMatches,
  hasNucMainCampus,
  normalizeInstitutionName,
  validateNucUniversityDirectory,
} from "./nucUniversitySeed.js";

export const EXPECTED_NUC_UNIVERSITY_COUNT = 355;

const toInstitutionSummary = (institution) => ({
  id: String(institution._id),
  name: institution.name,
  shortName: institution.shortName || "",
  nucId: institution.nucId || "",
  type: institution.type || "",
  state: institution.state || "",
  campuses: (institution.campuses || []).map((campus) => ({
    id: campus._id == null ? "" : String(campus._id),
    name: campus.name,
    active: campus.active !== false,
  })),
});

function findPotentialDuplicates(institutions, universities) {
  const identityGroups = new Map();
  const addIdentity = (value, institution, field) => {
    if (typeof value !== "string" || !value.trim()) return;
    const key = normalizeInstitutionName(value);
    const group = identityGroups.get(key) || new Map();
    const existing = group.get(String(institution._id)) || {
      institution,
      fields: [],
    };
    if (!existing.fields.includes(field)) existing.fields.push(field);
    group.set(String(institution._id), existing);
    identityGroups.set(key, group);
  };

  for (const institution of institutions) {
    addIdentity(institution.name, institution, "name");
    addIdentity(institution.shortName, institution, "shortName");
  }

  const existingIdentityCollisions = [];
  for (const [normalizedIdentity, group] of identityGroups) {
    if (group.size < 2) continue;
    existingIdentityCollisions.push({
      normalizedIdentity,
      institutions: [...group.values()].map(({ institution, fields }) => ({
        ...toInstitutionSummary(institution),
        matchedIdentityFields: fields,
      })),
    });
  }

  const nucAliasGroups = new Map();
  for (const university of universities) {
    for (const alias of [university.name, ...(university.legacyNames || [])]) {
      const key = normalizeInstitutionName(alias);
      const group = nucAliasGroups.get(key) || new Map();
      group.set(String(university.nucId), university);
      nucAliasGroups.set(key, group);
    }
  }
  const nucIdentityCollisions = [];
  for (const [normalizedIdentity, group] of nucAliasGroups) {
    if (group.size < 2) continue;
    nucIdentityCollisions.push({
      normalizedIdentity,
      universities: [...group.values()].map((university) => ({
        nucId: university.nucId,
        name: university.name,
      })),
    });
  }

  return { existingIdentityCollisions, nucIdentityCollisions };
}

export function auditNucUniversityDirectory(directory, institutions) {
  const universities = validateNucUniversityDirectory(directory);
  if (universities.length !== EXPECTED_NUC_UNIVERSITY_COUNT) {
    throw new Error(
      `NUC audit requires ${EXPECTED_NUC_UNIVERSITY_COUNT} universities; found ${universities.length}.`,
    );
  }
  const matches = analyzeNucUniversityMatches(universities, institutions);
  const safeMatches = matches.filter((row) => row.matchedInstitution);
  const ambiguousMatches = matches
    .filter((row) => row.issues.length)
    .map((row) => ({
      nucId: row.university.nucId,
      name: row.university.name,
      type: row.university.type,
      state: row.university.state,
      issues: row.issues,
      candidates: row.candidates.map(({ institution, methods }) => ({
        ...toInstitutionSummary(institution),
        matchMethods: methods,
      })),
    }));
  const matchedInstitutionIds = new Set(
    safeMatches.map((row) => String(row.matchedInstitution._id)),
  );
  const ambiguousInstitutionIds = new Set(
    ambiguousMatches.flatMap((row) => row.candidates.map((candidate) => candidate.id)),
  );

  const unmatchedNucUniversities = matches
    .filter((row) => !row.matchedInstitution && !row.issues.length)
    .map(({ university }) => university);
  const proposedInsertions = unmatchedNucUniversities.map((university) => ({
    nucId: university.nucId,
    name: university.name,
    type: university.type,
    state: university.state,
    campusToCreate: "Main Campus",
  }));
  const proposedCampusAdditions = safeMatches
    .filter((row) => !hasNucMainCampus(row.matchedInstitution))
    .map((row) => ({
      nucId: row.university.nucId,
      institutionId: String(row.matchedInstitution._id),
      institutionName: row.matchedInstitution.name,
      campusToAdd: "Main Campus",
    }));

  const ritmanMatch = matches.find((row) => (
    row.university.name.startsWith("Ritman University")
  ));
  const ritmanCandidate = ritmanMatch?.matchedInstitution ||
    (ritmanMatch?.candidates.length === 1 ? ritmanMatch.candidates[0].institution : null);
  const ritmanCampus = ritmanCandidate?.campuses?.find(
    (campus) => normalizeInstitutionName(campus.name) === "main campus",
  );
  const duplicates = findPotentialDuplicates(institutions, universities);

  return {
    source: directory.source,
    counts: {
      nucUniversities: universities.length,
      institutionsExamined: institutions.length,
      campusesExamined: institutions.reduce(
        (count, institution) => count + (institution.campuses || []).length,
        0,
      ),
      exactNucMatches: safeMatches.length,
      unmatchedNucUniversities: unmatchedNucUniversities.length,
      existingInstitutionsNotMatched: institutions.filter(
        (institution) =>
          !matchedInstitutionIds.has(String(institution._id)) &&
          !ambiguousInstitutionIds.has(String(institution._id)),
      ).length,
      ambiguousMatches: ambiguousMatches.length,
      proposedInsertions: proposedInsertions.length,
      proposedCampusAdditions: proposedCampusAdditions.length,
    },
    exactMatches: safeMatches.map((row) => ({
      nucId: row.university.nucId,
      nucName: row.university.name,
      nucType: row.university.type,
      nucState: row.university.state,
      matchMethods: row.matchMethods,
      institution: toInstitutionSummary(row.matchedInstitution),
    })),
    unmatchedNucUniversities,
    existingInstitutionsNotMatched: institutions
      .filter(
        (institution) =>
          !matchedInstitutionIds.has(String(institution._id)) &&
          !ambiguousInstitutionIds.has(String(institution._id)),
      )
      .map(toInstitutionSummary),
    ambiguousMatches,
    potentialDuplicates: duplicates,
    ritman: {
      nucId: ritmanMatch?.university.nucId || "",
      exists: Boolean(ritmanCandidate),
      institution: ritmanCandidate ? toInstitutionSummary(ritmanCandidate) : null,
      mainCampusStatus: !ritmanCandidate
        ? "institution missing or ambiguous"
        : !ritmanCampus
          ? "missing"
          : ritmanCampus.active === false
            ? "inactive"
            : "active",
      mainCampusId: ritmanCampus?._id == null ? "" : String(ritmanCampus._id),
    },
    proposedInsertions,
    proposedCampusAdditions,
  };
}
