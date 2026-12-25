export const NUC_UNIVERSITY_COUNT = 355;

export function serializeInstitutionDirectory(institutions) {
  const serialized = institutions.map((institution) => {
    const plain = typeof institution.toObject === "function"
      ? institution.toObject()
      : { ...institution };
    plain.campuses = (plain.campuses || []).filter(
      (campus) => campus.active !== false,
    );
    return plain;
  });

  const availableNucCount = new Set(
    serialized
      .filter((institution) => institution.nucId)
      .map((institution) => String(institution.nucId)),
  ).size;
  return {
    institutions: serialized,
    directory: {
      expectedNucCount: NUC_UNIVERSITY_COUNT,
      availableNucCount,
      complete: availableNucCount >= NUC_UNIVERSITY_COUNT,
    },
  };
}
