import nucDirectory from "../data/nucUniversities.json" with { type: "json" };
import { normalizeInstitutionName } from "./nucUniversitySeed.js";
import {
  isNucRegistrationCampusId,
  isNucRegistrationInstitutionId,
} from "./institutionDirectory.js";

export class InstitutionSelectionError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "InstitutionSelectionError";
    this.status = status;
  }
}

export async function resolveRegistrationInstitutionSelection({
  institutionId,
  campusId,
  findInstitutionById,
  findNucCandidates,
  createNucInstitution,
  saveInstitution,
}) {
  let institution;
  let university;
  const campusToken = String(campusId || "").match(/^nuc-campus:(\d+):main$/);

  if (isNucRegistrationInstitutionId(institutionId)) {
    const nucId = institutionId.slice("nuc:".length);
    university = nucDirectory.universities.find(
      (record) => String(record.nucId) === nucId,
    );
    if (!university || !isNucRegistrationCampusId(campusId, nucId)) {
      throw new InstitutionSelectionError("Choose a university and its Main Campus.");
    }

    const candidates = await findNucCandidates(university);
    if (candidates.length > 1) {
      throw new InstitutionSelectionError(
        "This university has multiple matching records. Contact support to resolve the listing.",
        409,
      );
    }
    institution = candidates[0] || await createNucInstitution(university);
    if (!institution || institution.active === false) {
      throw new InstitutionSelectionError("This university is not currently available.", 409);
    }
    if (
      (institution.nucId &&
        String(institution.nucId) !== String(university.nucId)) ||
      (institution.state &&
        ![university.state, university.sourceState]
          .filter(Boolean)
          .some((state) => normalizeInstitutionName(state) === normalizeInstitutionName(institution.state))) ||
      (institution.type && institution.type !== university.type)
    ) {
      throw new InstitutionSelectionError(
        "This university listing conflicts with an existing institution record. Contact support.",
        409,
      );
    }
  } else {
    institution = await findInstitutionById(institutionId);
    if (!institution || institution.active === false) {
      throw new InstitutionSelectionError("Choose an available university.");
    }
    if (campusToken) {
      university = nucDirectory.universities.find(
        (record) => String(record.nucId) === campusToken[1],
      );
      if (!university) {
        throw new InstitutionSelectionError("Choose an available campus for this university.");
      }
      const candidates = await findNucCandidates(university);
      if (
        candidates.length !== 1 ||
        String(candidates[0]._id) !== String(institution._id)
      ) {
        throw new InstitutionSelectionError("Choose a campus belonging to this university.");
      }
    }
  }

  const isDefaultMainCampus = Boolean(
    university && isNucRegistrationCampusId(campusId, university.nucId),
  );
  const mainCampus = (institution.campuses || []).find(
    (campus) => normalizeInstitutionName(campus.name) === "main campus",
  );
  if (isDefaultMainCampus) {
    if (mainCampus) {
      if (mainCampus.active === false) {
        mainCampus.active = true;
        await saveInstitution(institution);
      }
    } else {
      institution.campuses.push({ name: "Main Campus", active: true });
      await saveInstitution(institution);
    }
    const availableMainCampus = institution.campuses.find(
      (campus) => normalizeInstitutionName(campus.name) === "main campus",
    );
    return { institution: institution._id, campus: availableMainCampus._id };
  }

  const selectedCampus = (institution.campuses || []).find(
    (campus) => String(campus._id) === String(campusId) && campus.active !== false,
  );
  if (!selectedCampus) {
    throw new InstitutionSelectionError("Choose an available campus for this university.");
  }
  return { institution: institution._id, campus: selectedCampus._id };
}
