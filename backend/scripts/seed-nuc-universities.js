import "dotenv/config";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { connectDBWithoutAutomaticSchemaWrites } from "../src/config/db.js";
import Institution from "../src/models/Institution.js";
import {
  planNucUniversitySeed,
  validateNucUniversityDirectory,
} from "../src/services/nucUniversitySeed.js";
import { executeNucUniversitySeed } from "../src/services/nucUniversitySeedExecution.js";
import {
  requireNucSeedApplyTarget,
  verifyProductionMongoConnection,
} from "../src/services/productionMongoTarget.js";

const directoryPath = fileURLToPath(
  new URL("../src/data/nucUniversities.json", import.meta.url),
);

async function run() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const target = requireNucSeedApplyTarget(args, process.env);

  const directory = JSON.parse(await fs.readFile(directoryPath, "utf8"));
  const universities = validateNucUniversityDirectory(directory);
  await connectDBWithoutAutomaticSchemaWrites();

  try {
    if (target) verifyProductionMongoConnection(target, mongoose.connection);
    const existingInstitutions = await Institution.find({});
    const plans = planNucUniversitySeed(universities, existingInstitutions);

    await executeNucUniversitySeed(plans, {
      apply,
      saveInstitution: (institution) => (
        institution instanceof Institution
          ? institution.save()
          : new Institution(institution).save()
      ),
      log: console.log,
    });
  } finally {
    await mongoose.disconnect();
  }
}

run().catch((error) => {
  const safeMessage = error?.message?.startsWith("Production MongoDB operation refused:")
    ? error.message
    : "NUC university seed failed. Connection strings and credentials were not logged.";
  console.error(safeMessage);
  process.exitCode = 1;
});
