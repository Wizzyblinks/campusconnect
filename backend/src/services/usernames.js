import { randomBytes } from "crypto";

const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9._]{1,22}[a-z0-9])$/;
const DISPLAY_NAME_PATTERN = /^[\p{L}\p{M}\p{N} .,'’()-]+$/u;

export const normalizeUsername = (value) => String(value || "").trim().toLowerCase();

export const isValidUsername = (value) =>
  typeof value === "string" &&
  value.length >= 3 &&
  value.length <= 24 &&
  USERNAME_PATTERN.test(value);

export const normalizeDisplayName = (value) =>
  String(value || "")
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();

export const isValidDisplayName = (value) => {
  if (typeof value !== "string") return false;
  const normalized = normalizeDisplayName(value);
  return normalized.length >= 2 &&
    normalized.length <= 80 &&
    !/[<>]/u.test(value) &&
    DISPLAY_NAME_PATTERN.test(normalized) &&
    !/[\u{1d400}-\u{1d7ff}\u{24b6}-\u{24e9}\u{ff01}-\u{ff60}]/u.test(value) &&
    !/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u.test(value);
};

export const createUniqueUsername = async (UserModel, name) => {
  const base =
    String(name || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "")
      .slice(0, 17) || "student";

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = `${base}${randomBytes(3).toString("hex")}`;
    if (!(await UserModel.exists({ username: candidate }))) return candidate;
  }

  throw new Error("Could not allocate a unique username.");
};
