export const normalizeUserIdentity = (user) => {
  if (!user || typeof user !== "object") return user;
  return { ...user, _id: user._id || user.id };
};

export const normalizeDisplayName = (value) =>
  [...String(value || "")].filter((character) => {
    const codePoint = character.codePointAt(0);
    return codePoint > 0x1f &&
      !(codePoint >= 0x7f && codePoint <= 0x9f) &&
      !(codePoint >= 0x200b && codePoint <= 0x200f) &&
      !(codePoint >= 0x202a && codePoint <= 0x202e) &&
      !(codePoint >= 0x2060 && codePoint <= 0x206f) &&
      codePoint !== 0xfeff;
  }).join("")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();

export const validateDisplayName = (value) => {
  const normalized = normalizeDisplayName(value);
  if (normalized.length < 2 || normalized.length > 80) {
    return "Display name must be 2 to 80 characters.";
  }
  for (const character of String(value || "")) {
    const codePoint = character.codePointAt(0);
    if (
      codePoint <= 0x1f ||
      (codePoint >= 0x7f && codePoint <= 0x9f) ||
      (codePoint >= 0x200b && codePoint <= 0x200f) ||
      (codePoint >= 0x202a && codePoint <= 0x202e) ||
      (codePoint >= 0x2060 && codePoint <= 0x206f) ||
      codePoint === 0xfeff
    ) {
      return "Display name cannot contain control or invisible characters.";
    }
    if (
      codePoint === 0xfe0f ||
      codePoint === 0xfe0e ||
      (codePoint >= 0x2600 && codePoint <= 0x27bf) ||
      (codePoint >= 0x1f000 && codePoint <= 0x1faff) ||
      (codePoint >= 0x1f1e6 && codePoint <= 0x1f1ff) ||
      (codePoint >= 0x1d400 && codePoint <= 0x1d7ff) ||
      (codePoint >= 0x24b6 && codePoint <= 0x24e9) ||
      (codePoint >= 0xff01 && codePoint <= 0xff60) ||
      (codePoint >= 0xe0067 && codePoint <= 0xe007f)
    ) {
      return "Display name cannot contain emojis or decorative symbols.";
    }
  }
  if (/[<>]/u.test(value) || /(?:script|javascript):/iu.test(value)) {
    return "Display name cannot contain HTML or script markup.";
  }
  if (/[<>]/u.test(value) || /(?:script|javascript):/iu.test(value)) {
    return "Display name cannot contain HTML or script markup.";
  }
  if (!/^[\p{L}\p{M}\p{N} .,'’()-]+$/u.test(normalized)) {
    return "Display name contains unsupported symbols.";
  }
  return "";
};
