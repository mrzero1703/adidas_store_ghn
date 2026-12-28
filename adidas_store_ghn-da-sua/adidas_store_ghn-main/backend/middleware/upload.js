const { mkdirSync } = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const multer = require('multer');

const uploadDir = path.join(__dirname, '..', 'uploads');

const storage = multer.diskStorage({
  destination: (req, file, callback) => callback(null, uploadDir),
  filename: (req, file, callback) => {
    const extension = path.extname(file.originalname) || '.jpg';
    callback(null, `adidas_${randomUUID()}${extension}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, callback) => {
    if (file.mimetype.startsWith('image/')) {
      return callback(null, true);
    }
    callback(Object.assign(new Error('Chỉ chấp nhận tệp hình ảnh.'), { status: 400 }));
  }
});

function prepareUploadDirectory() {
  mkdirSync(uploadDir, { recursive: true });
  return uploadDir;
}

module.exports = { upload, prepareUploadDirectory };
