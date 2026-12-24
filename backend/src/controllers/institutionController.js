import Institution from "../models/Institution.js";

export const createInstitution = async (req, res) => {
  try {
    const { name, shortName, state, campuses = [], type, verificationMethod, officialVerificationUrl } = req.body;
    const normalizedName = String(name || "").trim();
    if (!normalizedName || !String(state || "").trim()) {
      return res.status(400).json({ message: "Institution name and state are required" });
    }
    const duplicate = await Institution.findOne({ name: { $regex: `^${normalizedName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } });
    if (duplicate) {
      return res.status(409).json({ message: "An institution with this name already exists" });
    }
    const normalizedCampuses = Array.from(new Map(
      (Array.isArray(campuses) ? campuses : [])
        .map((campus) => typeof campus === "string" ? { name: campus } : campus)
        .filter((campus) => String(campus?.name || "").trim())
        .map((campus) => [String(campus.name).trim().toLowerCase(), {
          name: String(campus.name).trim(),
          active: campus.active !== false,
        }]),
    ).values());

    const institution = await Institution.create({
      name: normalizedName,
      shortName: String(shortName || "").trim(),
      state: String(state).trim(),
      type: ["federal", "state", "private", "other"].includes(type) ? type : "other",
      verificationMethod: ["manual", "ritman_qr", "official_api"].includes(verificationMethod) ? verificationMethod : "manual",
      officialVerificationUrl: String(officialVerificationUrl || "").trim(),
      campuses: normalizedCampuses,
    });

    res.status(201).json({
      message: "Institution created",
      institution,
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to create institution",
      error: error.message,
    });
  }
};

export const getInstitutions = async (req, res) => {
  try {
    const institutions = await Institution.find({ active: true })
      .select("name shortName state type campuses active verificationMethod officialVerificationUrl")
      .sort({ name: 1 });

    res.json({
      institutions: institutions.map((institution) => {
        const plain = institution.toObject();
        plain.campuses = (plain.campuses || []).filter((campus) => campus.active !== false);
        return plain;
      }),
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch institutions",
      error: error.message,
    });
  }
};

export const updateInstitution = async (req, res) => {
  try {
    const institution = await Institution.findById(req.params.id);
    if (!institution) {
      return res.status(404).json({ message: "Institution not found" });
    }

    const allowed = ["name", "shortName", "state", "type", "active", "verificationMethod", "officialVerificationUrl"];
    if (Object.keys(req.body || {}).some((key) => !allowed.includes(key))) {
      return res.status(400).json({ message: "Unsupported institution field" });
    }

    if (typeof req.body.name === "string" && req.body.name.trim()) {
      const duplicate = await Institution.findOne({
        _id: { $ne: institution._id },
        name: { $regex: `^${req.body.name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
      });
      if (duplicate) return res.status(409).json({ message: "An institution with this name already exists" });
      institution.name = req.body.name.trim();
    }
    if (typeof req.body.shortName === "string") institution.shortName = req.body.shortName.trim();
    if (typeof req.body.state === "string" && req.body.state.trim()) institution.state = req.body.state.trim();
    if (["federal", "state", "private", "other"].includes(req.body.type)) institution.type = req.body.type;
    if (typeof req.body.active === "boolean") institution.active = req.body.active;
    if (["manual", "ritman_qr", "official_api"].includes(req.body.verificationMethod)) institution.verificationMethod = req.body.verificationMethod;
    if (typeof req.body.officialVerificationUrl === "string") institution.officialVerificationUrl = req.body.officialVerificationUrl.trim();

    await institution.save();
    return res.json({ message: "Institution updated", institution });
  } catch (error) {
    return res.status(500).json({ message: "Failed to update institution" });
  }
};

export const updateInstitutionCampuses = async (req, res) => {
  try {
    const institution = await Institution.findById(req.params.id);
    if (!institution) return res.status(404).json({ message: "Institution not found" });

    if (!Array.isArray(req.body?.campuses)) {
      return res.status(400).json({ message: "Campuses must be provided as a list" });
    }

    const seen = new Set();
    const campuses = [];
    for (const input of req.body.campuses) {
      const name = typeof input === "string" ? input.trim() : String(input?.name || "").trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) return res.status(409).json({ message: "Duplicate campus names are not allowed" });
      seen.add(key);

      if (input?.id) {
        const existing = institution.campuses.id(input.id);
        if (existing) {
          existing.name = name;
          existing.active = input.active !== false;
          campuses.push(existing);
          continue;
        }
      }
      campuses.push({ name, active: input?.active !== false });
    }

    institution.campuses = campuses;
    await institution.save();
    return res.json({ message: "Campuses updated", campuses: institution.campuses });
  } catch (error) {
    return res.status(500).json({ message: "Failed to update campuses" });
  }
};
