
const fs = require("fs");
const path = require("path");

// Hostinger persistent upload directory
const UPLOAD_DIR = process.env.UPLOAD_DIR
    ? path.resolve(process.env.UPLOAD_DIR)
    : path.join(process.cwd(), "uploads");

// Public image URL
const PUBLIC_UPLOAD_BASE_URL =
    (process.env.PUBLIC_UPLOAD_BASE_URL || "/uploads")
        .replace(/\/+$/, "");

// Create upload directory automatically
function ensureUploadDir() {
    if (!fs.existsSync(UPLOAD_DIR)) {
        fs.mkdirSync(UPLOAD_DIR, {
            recursive: true
        });
    }

    return UPLOAD_DIR;
}

// Generate public image URL
function getPublicImageUrl(filename) {
    if (!filename || path.basename(filename) !== filename) {
        throw new Error("Invalid image filename");
    }

    return `${PUBLIC_UPLOAD_BASE_URL}/${encodeURIComponent(filename)}`;
}

// Multer destination
function multerDestination(req, file, callback) {
    try {
        const directory = ensureUploadDir();
        callback(null, directory);
    } catch (error) {
        callback(error);
    }
}

module.exports = {
    UPLOAD_DIR,
    ensureUploadDir,
    getPublicImageUrl,
    multerDestination
};
