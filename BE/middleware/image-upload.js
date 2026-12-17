const multer = require('multer');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { MIME_TO_EXT, isValidImageBuffer, uploadImageObject } = require('../common/cloud-storage');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter(_req, file, callback) {
    const extension = path.extname(file.originalname).toLowerCase();
    const allowed = file.mimetype === 'image/jpeg' ? ['.jpg', '.jpeg'] : [MIME_TO_EXT[file.mimetype]];
    if (!MIME_TO_EXT[file.mimetype] || !allowed.includes(extension)) {
      return callback(new Error('Chỉ chấp nhận ảnh JPG, PNG hoặc WEBP.'));
    }
    callback(null, true);
  },
}).single('image');

module.exports = function imageUpload(folder) {
  return (req, res, next) => {
    upload(req, res, async (error) => {
      if (error) {
        return res.status(400).json({ message: error.code === 'LIMIT_FILE_SIZE' ? 'Ảnh tối đa 5 MB.' : error.message });
      }
      if (!req.file) {
        return res.status(400).json({ message: 'Vui lòng chọn ảnh trong field image.' });
      }
      const { buffer, mimetype } = req.file;
      if (!isValidImageBuffer(buffer, mimetype)) {
        return res.status(400).json({ message: 'Nội dung file không đúng định dạng ảnh.' });
      }
      try {
        const filename = `${randomUUID()}${MIME_TO_EXT[mimetype]}`;
        const uploaded = await uploadImageObject({
          folder,
          filename,
          buffer,
          contentType: mimetype,
        });
        return res.json({
          path: uploaded.path,
          url: uploaded.url,
          key: uploaded.key,
          storage: uploaded.storage,
        });
      } catch (failure) {
        if (failure?.status) {
          return res.status(failure.status).json({
            message: failure.message,
            ...(failure.code && { code: failure.code }),
          });
        }
        return next(failure);
      }
    });
  };
};
