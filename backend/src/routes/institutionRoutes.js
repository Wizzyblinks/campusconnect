import express from "express";
import {
  createInstitution,
  getInstitutions,
  updateInstitution,
  updateInstitutionCampuses,
} from "../controllers/institutionController.js";
import protect from "../middleware/authMiddleware.js";
import adminOnly from "../middleware/adminMiddleware.js";

const router = express.Router();

router.post("/", protect, adminOnly, createInstitution);
router.get("/", getInstitutions);
router.patch("/:id", protect, adminOnly, updateInstitution);
router.put("/:id/campuses", protect, adminOnly, updateInstitutionCampuses);

export default router;
