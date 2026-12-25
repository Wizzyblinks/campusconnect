import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import mongoose from "mongoose";
import { connectDBWithoutAutomaticSchemaWrites } from "../src/config/db.js";
import Institution from "../src/models/Institution.js";
import { auditNucUniversityDirectory } from "../src/services/nucUniversityAudit.js";
import {
  requireProductionMongoTarget,
  verifyProductionMongoConnection,
} from "../src/services/productionMongoTarget.js";

const directoryPath = fileURLToPath(
  new URL("../src/data/nucUniversities.json", import.meta.url),
);

export async function runNucUniversityAudit({
  environment = process.env,
  connection = mongoose.connection,
  connect = connectDBWithoutAutomaticSchemaWrites,
  disconnect = () => mongoose.disconnect(),
  findInstitutions = () => Institution.find({})
    .select("_id name shortName nucId type state campuses")
    .lean()
    .exec(),
  log = console.log,
} = {}) {
  const target = requireProductionMongoTarget(environment);
  const directory = JSON.parse(await fs.readFile(directoryPath, "utf8"));

  try {
    await connect();
    const verifiedTarget = verifyProductionMongoConnection(target, connection);
    const institutions = await findInstitutions();
    const report = auditNucUniversityDirectory(directory, institutions);

    log(
      `Verified target: ${verifiedTarget.environment}; MongoDB database "${verifiedTarget.database}"; production host matched (host withheld).`,
    );
    log(JSON.stringify(report, null, 2));
    return report;
  } finally {
    await disconnect();
  }
}

async function runCli() {
  if (process.argv.length > 2) {
    throw new Error("Audit refused: this read-only command accepts no arguments.");
  }
  await runNucUniversityAudit();
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  runCli().catch((error) => {
    const safeMessage = error?.message?.startsWith("Production MongoDB operation refused:")
      ? error.message
      : "NUC audit failed. Connection strings and credentials were not logged.";
    console.error(safeMessage);
    process.exitCode = 1;
  });
}
