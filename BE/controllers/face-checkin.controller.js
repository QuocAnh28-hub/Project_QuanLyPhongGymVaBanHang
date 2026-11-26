const FaceCheckin = require('../models/face-checkin.model');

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
      res.json(await FaceCheckin.listMembers());
    } catch (error) {
      handleError(res, error, 'Không thể tải danh sách khuôn mặt hội viên.');
    }
  },

  enroll: async (req, res) => {
    try {
      const result = await FaceCheckin.enrollFace(req.body?.HoiVienID, req.body?.descriptor, req.body?.AnhNguon);
      res.json({ message: 'Đã lưu dữ liệu khuôn mặt hội viên.', data: result });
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
