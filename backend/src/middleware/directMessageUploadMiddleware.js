import multer from "multer";

const uploadDirectMessageImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    if (["image/jpeg", "image/png", "image/webp", "application/octet-stream"].includes(file.mimetype)) {
      callback(null, true);
      return;
    }
    callback(new Error("Unsupported direct message image type"));
  },
});

export default uploadDirectMessageImage;
