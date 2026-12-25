export const normalizeInstitutionName = (name) => String(name || "")
  .normalize("NFC")
  .trim()
  .replace(/\s+/g, " ")
  .toLocaleLowerCase("en");

export function validateNucUniversityDirectory(directory) {
  if (
    !directory ||
    directory.source !== "https://enuc.nuc.edu.ng/nus" ||
    !Array.isArray(directory.universities) ||
    directory.universities.length === 0
  ) {
    throw new Error("The NUC university directory data is missing or invalid.");
  }

  const ids = new Set();
  const names = new Set();
  for (const university of directory.universities) {
    if (
      !university ||
      !/^\d+$/.test(String(university.nucId || "")) ||
      !String(university.name || "").trim() ||
      !String(university.state || "").trim() ||
      !["federal", "state", "private"].includes(university.type)
    ) {
      throw new Error("The NUC university directory contains an incomplete record.");
    }

    const name = normalizeInstitutionName(university.name);
    if (ids.has(String(university.nucId)) || names.has(name)) {
      throw new Error("The NUC university directory contains duplicate records.");
    }
    ids.add(String(university.nucId));
    names.add(name);
  }

  return directory.universities;
}

function buildInstitutionLookup(existingInstitutions) {
  const byNucId = new Map();
  const byName = new Map();
  existingInstitutions.forEach((institution, index) => {
    const id = institution._id == null ? `record-${index}` : String(institution._id);
    if (institution.nucId) {
      const records = byNucId.get(String(institution.nucId)) || [];
      records.push({ institution, id });
      byNucId.set(String(institution.nucId), records);
    }
    for (const [name, field] of [
      [institution.name, "name"],
      [institution.shortName, "shortName"],
    ]) {
      if (typeof name !== "string" || !name.trim()) continue;
      const key = normalizeInstitutionName(name);
      const records = byName.get(key) || [];
      records.push({ institution, id, field });
      byName.set(key, records);
    }
  });
  return { byNucId, byName };
}

export function analyzeNucUniversityMatches(universities, existingInstitutions) {
  const lookup = buildInstitutionLookup(existingInstitutions);
  const rows = universities.map((university) => {
    const candidates = new Map();
    const addCandidates = (matches, method) => {
      for (const candidate of matches) {
        const existing = candidates.get(candidate.id) || {
          ...candidate,
          methods: [],
        };
        const matchMethod = candidate.field === "shortName"
          ? `${method} via existing short name`
          : method;
        if (!existing.methods.includes(matchMethod)) existing.methods.push(matchMethod);
        candidates.set(candidate.id, existing);
      }
    };

    addCandidates(lookup.byNucId.get(String(university.nucId)) || [], "NUC ID");
    addCandidates(
      lookup.byName.get(normalizeInstitutionName(university.name)) || [],
      "official name",
    );
    for (const alias of university.legacyNames || []) {
      addCandidates(
        lookup.byName.get(normalizeInstitutionName(alias)) || [],
        `NUC alias: ${alias}`,
      );
    }

    const candidatesList = [...candidates.values()];
    const nucIdConflicts = candidatesList.filter(
      ({ institution }) =>
        institution.nucId &&
        String(institution.nucId) !== String(university.nucId),
    );
    const issues = [];
    if (candidates.size > 1) issues.push("multiple existing institution candidates");
    if (nucIdConflicts.length) issues.push("existing NUC ID conflicts with name match");

    const acceptedStates = new Set(
      [university.state, university.sourceState]
        .filter(Boolean)
        .map(normalizeInstitutionName),
    );
    const metadataConflicts = candidatesList.filter(({ institution }) => (
      (institution.state &&
        !acceptedStates.has(normalizeInstitutionName(institution.state))) ||
      (institution.type && institution.type !== university.type)
    ));
    if (metadataConflicts.length) {
      issues.push("existing institution state or ownership conflicts with NUC record");
    }
    return {
      university,
      candidates: candidatesList,
      issues,
      matchedInstitution: null,
      matchMethods: [],
    };
  });

  const candidatesByExistingId = new Map();
  for (const row of rows) {
    if (row.issues.length || row.candidates.length !== 1) continue;
    const [candidate] = row.candidates;
    const matches = candidatesByExistingId.get(candidate.id) || [];
    matches.push(row);
    candidatesByExistingId.set(candidate.id, matches);
  }

  for (const [existingId, matches] of candidatesByExistingId) {
    if (matches.length < 2) continue;
    for (const row of matches) {
      row.issues.push(`existing institution ${existingId} matches multiple NUC universities`);
    }
  }

  for (const row of rows) {
    if (row.issues.length) continue;
    if (row.candidates.length === 1) {
      row.matchedInstitution = row.candidates[0].institution;
      row.matchMethods = row.candidates[0].methods;
    }
  }

  return rows;
}

export function planNucUniversitySeed(universities, existingInstitutions) {
  return analyzeNucUniversityMatches(universities, existingInstitutions).map((row) => {
    const { university, candidates, issues, matchedInstitution, matchMethods } = row;
    if (issues.length) {
      if (issues.some((issue) => issue.includes("multiple existing institution candidates"))) {
        throw new Error(`Ambiguous existing institution match for "${university.name}".`);
      }
      if (issues.some((issue) => issue.includes("NUC ID conflicts"))) {
        const conflicting = candidates.find(
          ({ institution }) =>
            institution.nucId &&
            String(institution.nucId) !== String(university.nucId),
        )?.institution;
        throw new Error(
          `NUC ID conflict for existing institution "${conflicting?.name || university.name}".`,
        );
      }
      throw new Error(
        `Existing institution metadata conflicts with NUC record for "${university.name}".`,
      );
    }

    return { university, existingInstitution: matchedInstitution, matchMethods };
  });
}

export function hasNucMainCampus(institution) {
  return institution.campuses.some(
    (campus) => normalizeInstitutionName(campus.name) === "main campus",
  );
}

export function ensureNucMainCampus(institution) {
  const campus = institution.campuses.find((item) =>
    normalizeInstitutionName(item.name) === "main campus",
  );

  if (!campus) {
    institution.campuses.push({ name: "Main Campus", active: true });
    return "added";
  }
  if (campus.active === false) {
    campus.active = true;
    return "activated";
  }
  return "unchanged";
}

export function applyNucUniversityRecord(institution, university) {
  institution.name = university.name;
  institution.state = university.state;
  institution.type = university.type;
  institution.nucId = String(university.nucId);
  const campusChange = ensureNucMainCampus(institution);
  return { campusChange };
}
