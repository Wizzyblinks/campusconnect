import {
  applyNucUniversityRecord,
  hasNucMainCampus,
} from "./nucUniversitySeed.js";

export async function executeNucUniversitySeed(
  plans,
  { apply = false, saveInstitution, log = () => {} } = {},
) {
  const newInstitutions = plans.filter((plan) => !plan.existingInstitution).length;
  const matchedInstitutions = plans.length - newInstitutions;
  const campusesToAdd = plans.filter((plan) =>
    !plan.existingInstitution || !hasNucMainCampus(plan.existingInstitution),
  ).length;

  if (!apply) {
    log(
      `Dry run only: ${plans.length} NUC universities, ${matchedInstitutions} existing matches, ${newInstitutions} new records, ${campusesToAdd} Main Campus entries to add.`,
    );
    log("No database records were changed. Add --apply to apply this repeatable upsert.");
    return {
      applied: false,
      newInstitutions,
      matchedInstitutions,
      campusesToAdd,
    };
  }
  if (typeof saveInstitution !== "function") {
    throw new Error("A persistence function is required to apply the NUC seed.");
  }

  let created = 0;
  let updated = 0;
  let campusesAdded = 0;
  let campusesActivated = 0;

  for (const plan of plans) {
    const institution = plan.existingInstitution || {
      active: true,
      campuses: [],
    };
    const { campusChange } = applyNucUniversityRecord(institution, plan.university);

    await saveInstitution(institution);
    if (plan.existingInstitution) updated += 1;
    else created += 1;
    if (campusChange === "added") campusesAdded += 1;
    if (campusChange === "activated") campusesActivated += 1;
  }

  const result = {
    applied: true,
    created,
    updated,
    campusesAdded,
    campusesActivated,
  };
  log(
    `NUC seed applied: ${created} institutions created, ${updated} existing institutions updated, ${campusesAdded} Main Campus entries added, ${campusesActivated} activated.`,
  );
  return result;
}
