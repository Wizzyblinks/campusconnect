const INSTITUTIONS_ENDPOINT = "/api/institutions";

function readInstitutions(
  response,
  { requireDirectoryMetadata = true, requireCompleteDirectory = true } = {},
) {
  if (!response || !Array.isArray(response.institutions)) {
    throw new Error("The university directory returned an invalid response. Please try again.");
  }
  const directory = response.directory;
  if (requireDirectoryMetadata && (
    !directory ||
    !Number.isSafeInteger(directory.expectedNucCount) ||
    directory.expectedNucCount < 1 ||
    !Number.isSafeInteger(directory.availableNucCount) ||
    directory.availableNucCount < 0 ||
    typeof directory.complete !== "boolean"
  )) {
    throw new Error("The university directory returned invalid completeness details. Please retry.");
  }
  if (requireDirectoryMetadata && requireCompleteDirectory && (
    directory.complete !== true ||
    directory.availableNucCount < directory.expectedNucCount
  )) {
    const available = Number.isSafeInteger(directory?.availableNucCount)
      ? directory.availableNucCount
      : 0;
    const expected = Number.isSafeInteger(directory?.expectedNucCount)
      ? directory.expectedNucCount
      : "all";
    throw new Error(`The university directory is incomplete (${available} of ${expected} verified universities). Please retry.`);
  }

  const valid = response.institutions.every((institution) =>
    institution &&
    typeof institution._id === "string" &&
    typeof institution.name === "string" &&
    Array.isArray(institution.campuses) &&
    (institution.nucId === undefined || typeof institution.nucId === "string"),
  );
  if (!valid) {
    throw new Error("The university directory contains incomplete records. Please try again.");
  }

  return response.institutions;
}

export async function loadInstitutionDirectory(request) {
  const firstPage = await request(INSTITUTIONS_ENDPOINT, { method: "GET" });
  const pagination = firstPage?.pagination;
  let totalPages;
  if (pagination !== undefined) {
    totalPages = Number(pagination?.totalPages ?? pagination?.pages);
    if (!Number.isSafeInteger(totalPages) || totalPages < 1) {
      throw new Error("The university directory returned invalid pagination details. Please try again.");
    }
  }
  const institutions = readInstitutions(firstPage, {
    requireCompleteDirectory: pagination === undefined,
  });

  if (pagination !== undefined) {
    for (let page = 2; page <= totalPages; page += 1) {
      const response = await request(`${INSTITUTIONS_ENDPOINT}?page=${page}`, {
        method: "GET",
      });
      institutions.push(...readInstitutions(response, { requireDirectoryMetadata: false }));
    }
  }

  const ids = new Set();
  for (const institution of institutions) {
    if (ids.has(institution._id)) {
      throw new Error("The university directory returned duplicate records. Please try again.");
    }
    ids.add(institution._id);
  }
  const officialIds = new Set(
    institutions
      .filter((institution) => institution.nucId)
      .map((institution) => institution.nucId),
  );
  const officialRecords = institutions.filter((institution) => institution.nucId);
  if (officialIds.size !== officialRecords.length) {
    throw new Error("The university directory returned duplicate NUC records. Please retry.");
  }
  if (officialIds.size < firstPage.directory.expectedNucCount) {
    throw new Error(
      `The university directory is incomplete (${officialIds.size} of ${firstPage.directory.expectedNucCount} verified universities). Please retry.`,
    );
  }

  return institutions;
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
