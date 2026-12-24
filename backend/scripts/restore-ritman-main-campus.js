import "dotenv/config";
import mongoose from "mongoose";
import Institution from "../src/models/Institution.js";
import { planRitmanMainCampusRestore } from "../src/services/ritmanMainCampusRestore.js";

const run = async () => {
  if (!process.env.MONGO_URI) {
    throw new Error("Database configuration is missing.");
  }
  await mongoose.connect(process.env.MONGO_URI);

  const institution = await Institution.findOne({ name: "Ritman University" });
  const plan = planRitmanMainCampusRestore(institution);
  if (!plan.changed) {
    console.log("Ritman University already has Main Campus. No changes are needed.");
    return;
  }

  const change = `institution ${plan.institutionId}, campus ${plan.campusId}: "${plan.previousName}" to "${plan.campusName}"`;
  if (!process.argv.includes("--apply")) {
    console.log(`Dry run: would change ${change}. No database changes were applied.`);
    console.log("Review the target database, then rerun with --apply to make this in-place update.");
    return;
  }

  const result = await Institution.updateOne(
    {
      _id: plan.institutionId,
      campuses: {
        $elemMatch: { _id: plan.campusId, name: plan.previousName },
      },
    },
    { $set: { "campuses.$.name": plan.campusName } },
  );
  if (result.modifiedCount !== 1) {
    throw new Error("The campus record was not updated.");
  }
  const updated = await Institution.exists({
    _id: plan.institutionId,
    campuses: {
      $elemMatch: { _id: plan.campusId, name: plan.campusName },
    },
  });
  if (!updated) {
    throw new Error("The updated campus record could not be verified.");
  }
  console.log(`Restored ${change}. Existing institution and campus IDs were preserved.`);
};

try {
  await run();
} catch {
  console.error("Ritman campus update failed. No database details were logged.");
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
