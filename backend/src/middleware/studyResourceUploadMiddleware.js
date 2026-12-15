import multer from "multer";

const uploadStudyResource = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    const isPdf = file.mimetype === "application/pdf" && /\.pdf$/i.test(file.originalname);
    const isText = file.mimetype === "text/plain" && /\.txt$/i.test(file.originalname);
    if (isPdf || isText) return callback(null, true);
    return callback(new Error("Unsupported study resource type"));
  },
});

export default uploadStudyResource;
