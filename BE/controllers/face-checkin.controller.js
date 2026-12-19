const fs = require('node:fs');
const path = require('node:path');
const FaceCheckin = require('../models/face-checkin.model');
const { fetchSafeImage } = require('../common/image-url');
const { resolveLegacyUploadUrl } = require('../common/cloud-storage');

const UPLOADS_ROOT = typeof __dirname === 'string'
  ? path.resolve(__dirname, '..', 'uploads')
  : '/uploads';

function handleError(res, error, fallback) {
  if (error?.status) {
    return res.status(error.status).json({
      message: error.message,
      code: error.code,
      ...(error.data && { data: error.data }),
    });
  }
  console.error(fallback, error);
  return res.status(500).json({ message: fallback });
}

const FaceCheckinController = {
  getSettings: async (_req, res) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.json(await FaceCheckin.getOverview());
    } catch (error) {
      handleError(res, error, 'Không thể tải cấu hình nhận diện khuôn mặt.');
    }
  },

  updateSettings: async (req, res) => {
    try {
      const settings = await FaceCheckin.updateSettings(req.body || {});
      res.json({ message: 'Đã lưu cài đặt nhận diện khuôn mặt.', settings });
    } catch (error) {
      handleError(res, error, 'Không thể lưu cài đặt nhận diện khuôn mặt.');
    }
  },

  listMembers: async (_req, res) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.json(await FaceCheckin.listMembers());
    } catch (error) {
      handleError(res, error, 'Không thể tải danh sách khuôn mặt hội viên.');
    }
  },

  getAvatar: async (req, res) => {
    try {
      const member = await FaceCheckin.getAvatarSource(req.params.HoiVienID);
      const source = typeof member.AnhDaiDien === 'string' ? member.AnhDaiDien.trim() : '';
      if (!source) {
        return res.status(404).json({ message: 'Hội viên chưa có ảnh đại diện.' });
      }
      if (source.startsWith('/uploads/')) {
        const relative = source.replace(/^\/uploads\//, '');
        const resolved = path.resolve(UPLOADS_ROOT, relative);
        if (resolved.startsWith(`${UPLOADS_ROOT}${path.sep}`) && fs.existsSync(resolved)) {
          return res.sendFile(resolved);
        }
        const cloudUrl = resolveLegacyUploadUrl(source);
        if (cloudUrl) {
          const { buffer, contentType } = await fetchSafeImage(cloudUrl);
          res.set('Content-Type', contentType);
          res.set('X-Content-Type-Options', 'nosniff');
          res.set('Cache-Control', 'no-store');
          return res.send(buffer);
        }
        return res.status(404).json({ message: 'Không tìm thấy file ảnh đại diện.' });
      }
      if (/^https?:\/\//i.test(source)) {
        const { buffer, contentType } = await fetchSafeImage(source);
        res.set('Content-Type', contentType);
        res.set('X-Content-Type-Options', 'nosniff');
        res.set('Cache-Control', 'no-store');
        return res.send(buffer);
      }
      return res.status(400).json({ message: 'Đường dẫn ảnh đại diện không hợp lệ.' });
    } catch (error) {
      handleError(res, error, 'Không thể tải ảnh đại diện hội viên.');
    }
  },

  enroll: async (req, res) => {
    try {
      const result = await FaceCheckin.enrollFace(req.body?.HoiVienID, req.body?.descriptor);
      res.json({ message: 'Đã lưu dữ liệu khuôn mặt từ ảnh đại diện hội viên.', data: result });
    } catch (error) {
      handleError(res, error, 'Không thể lưu dữ liệu khuôn mặt hội viên.');
    }
  },

  removeEnroll: async (req, res) => {
    try {
      const result = await FaceCheckin.removeFace(req.params.HoiVienID);
      res.json({ message: result.deleted ? 'Đã xóa dữ liệu khuôn mặt.' : 'Không có dữ liệu khuôn mặt để xóa.', ...result });
    } catch (error) {
      handleError(res, error, 'Không thể xóa dữ liệu khuôn mặt.');
    }
  },

  recognize: async (req, res) => {
    try {
      const result = await FaceCheckin.recognize(req.body?.descriptor, { confirm: req.body?.confirm });
      res.json(result);
    } catch (error) {
      handleError(res, error, 'Không thể nhận diện khuôn mặt.');
    }
  },

  confirm: async (req, res) => {
    try {
      const result = await FaceCheckin.confirmCheckIn(req.body?.HoiVienID, {
        similarity: req.body?.similarity,
        distance: req.body?.distance,
      });
      res.status(201).json({ message: 'Check-in khuôn mặt thành công', data: result.checkin, member: result.member });
    } catch (error) {
      handleError(res, error, 'Không thể xác nhận check-in khuôn mặt.');
    }
  },
};

module.exports = FaceCheckinController;
