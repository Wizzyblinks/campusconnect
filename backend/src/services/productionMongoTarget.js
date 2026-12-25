import { isIP } from "node:net";
import { getMongoUri } from "../config/db.js";

const NON_PRODUCTION_LABEL = /(?:^|[.-])(?:local|localhost|staging|stage|sandbox|dev|development|test|testing|uat)(?:$|[.-])/i;
const NON_PRODUCTION_DATABASE_LABEL = /(?:^|[-_])(?:local|localhost|staging|stage|sandbox|dev|development|test|testing|uat)(?:$|[-_])/i;

function isLocalHost(host) {
  const address = host.replace(/^\[|\]$/g, "");
  const addressVersion = isIP(address);
  const isLoopbackAddress = addressVersion === 4
    ? address.startsWith("127.") || address === "0.0.0.0"
    : addressVersion === 6 && (
      new URL(`http://[${address}]/`).hostname === "[::1]" ||
      new URL(`http://[${address}]/`).hostname.toLowerCase().startsWith("[::ffff:7f")
    );

  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    isLoopbackAddress
  );
}

export function requireProductionMongoTarget(environment = process.env) {
  if (
    environment.NODE_ENV !== "production" ||
    environment.STACKSHIFT_ENVIRONMENT !== "production"
  ) {
    throw new Error(
      "Production MongoDB operation refused: run only in the StackShift production environment.",
    );
  }

  const expectedHost = String(environment.STACKSHIFT_PRODUCTION_MONGO_HOST || "")
    .trim()
    .toLowerCase()
    .replace(/\.$/, "");
  const expectedDatabase = String(environment.STACKSHIFT_PRODUCTION_MONGO_DATABASE || "").trim();
  if (!expectedHost || !expectedDatabase) {
    throw new Error(
      "Production MongoDB operation refused: configure the expected production host and database name.",
    );
  }
  if (
    isLocalHost(expectedHost) ||
    NON_PRODUCTION_LABEL.test(expectedHost) ||
    NON_PRODUCTION_DATABASE_LABEL.test(expectedDatabase)
  ) {
    throw new Error(
      "Production MongoDB operation refused: the configured target is local or marked non-production.",
    );
  }

  getMongoUri(environment);
  return { expectedHost, expectedDatabase };
}

export function requireNucSeedApplyTarget(args, environment = process.env) {
  if (!args.includes("--apply")) return null;
  if (!args.includes("--allow-production")) {
    throw new Error(
      "Production MongoDB operation refused: applying the NUC seed requires --apply --allow-production.",
    );
  }
  return requireProductionMongoTarget(environment);
}

export function verifyProductionMongoConnection(target, connection) {
  const actualHost = String(connection.host || "")
    .trim()
    .toLowerCase()
    .replace(/\.$/, "");
  const actualDatabase = String(connection.name || "").trim();
  if (
    actualHost !== target.expectedHost ||
    actualDatabase !== target.expectedDatabase
  ) {
    throw new Error(
      "Production MongoDB operation refused: the connected host or database does not match the configured production target.",
    );
  }
  return {
    environment: "StackShift production",
    database: actualDatabase,
  };
}
