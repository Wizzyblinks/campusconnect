import express from "express";
import multer from "multer";
import {
  createNews,
  deleteNews,
  getAdminNews,
  getCampusNews,
  updateNews,
} from "../controllers/newsController.js";
import protect from "../middleware/authMiddleware.js";
import adminOnly from "../middleware/adminMiddleware.js";
import uploadNewsImage from "../middleware/newsUploadMiddleware.js";
const router = express.Router();

router.post("/", protect, adminOnly, uploadNewsImage.single("image"), createNews);
router.get("/campus", protect, getCampusNews);
router.get("/admin", protect, adminOnly, getAdminNews);
router.patch("/:id", protect, adminOnly, uploadNewsImage.single("image"), updateNews);
router.delete("/:id", protect, adminOnly, deleteNews);

router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    return res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
      message: error.code === "LIMIT_FILE_SIZE"
        ? "The news image must be 10 MB or smaller."
        : "Choose one supported news image.",
    });
  }
  if (error.message === "Unsupported news image type") {
    return res.status(400).json({ message: "Choose a JPG, PNG, or WebP news image." });
  }
  return next(error);
});

export default router;
