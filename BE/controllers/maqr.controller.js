const crypto = require('crypto');
const Maqr = require('../models/maqr.model');
const { positiveInteger, sendDbError } = require('../common/controller-helpers');
const { getEnvVar } = require('../common/runtime-env');

function ownerId(token) {
  try {
    const parts = token.split('.'), secret = getEnvVar('CHECKIN_TOKEN_SECRET');
    if (parts.length !== 3 || parts[0] !== 'v1' || !secret) return null;
    const expected = crypto.createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
    const received = Buffer.from(parts[2], 'base64url');
    if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) return null;
    const id = Number(JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).h);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch (_) { return null; }
}

const mask = token => token.startsWith('v1.') ? `${token.slice(0, 10)}...${token.slice(-4)}` : `${token.slice(0, 8)}...${token.slice(-4)}`;

const MaqrController = {

  cleanupExpired: (_req, res) => {
    Maqr.cleanupExpired((error, result) => {
      if (error) return res.status(500).json({ message: 'Không thể dọn QR hết hạn và không hoạt động' });
      res.json({ message: `Đã xóa ${result.deleted} mã QR hết hạn & không hoạt động.`, data: result });
    });
  },

  getAdmin: (_req, res) => {
    Maqr.getAdmin((err, rows) => {
      if (err) return res.status(500).json({ message: 'Không thể tải danh sách QR' });
      const ids = [...new Set(rows.map(row => ownerId(row.MaCode)).filter(Boolean))];
      Maqr.getMembers(ids, (memberError, members) => {
        if (memberError) return res.status(500).json({ message: 'Không thể tải chủ sở hữu QR' });
        const byId = new Map(members.map(member => [member.HoiVienID, member]));
        res.json(rows.map(row => {
          const HoiVienID = ownerId(row.MaCode), member = byId.get(HoiVienID);
          return { ...row, MaCode: mask(row.MaCode), HoiVienID, HoTen: member?.HoTen || '—', SoDienThoai: member?.SoDienThoai || null };
        }));
      });
    });
  },

  revoke: (req, res) => {
    const id = Number(req.params.MaQRID);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'MaQRID không hợp lệ' });
    Maqr.revoke(id, (err, result) => err ? res.status(err.status || 500).json({ message: err.message || 'Không thể thu hồi QR' }) : res.json({ message: 'Đã thu hồi QR', data: result }));
  },

  getAll: (_req, res) => {
    Maqr.getAll((err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy danh sách QR');
      res.json((result || []).map((row) => ({
        ...row,
        MaCode: typeof row.MaCode === 'string' ? mask(row.MaCode) : row.MaCode,
      })));
    });
  },

  getById: (req, res) => {
    const id = positiveInteger(req.params.MaQRID);
    if (!id) return res.status(400).json({ message: 'MaQRID không hợp lệ' });

    Maqr.getById(id, (err, result) => {
      if (err) return sendDbError(res, err, 'Lỗi khi lấy thông tin QR');

      if (!result || result.length === 0) {
        return res.status(404).json({
          message: 'Không tìm thấy dữ liệu'
        });
      }

      const row = result[0];
      res.json({
        ...row,
        MaCode: typeof row.MaCode === 'string' ? mask(row.MaCode) : row.MaCode,
      });
    });
  },

  create: (_req, res) => res.status(405).json({ message: 'Không hỗ trợ tạo QR qua endpoint này.' }),
  update: (_req, res) => res.status(405).json({ message: 'Không hỗ trợ sửa QR qua endpoint này.' }),
  delete: (_req, res) => res.status(405).json({ message: 'Vui lòng dùng endpoint /maqr/admin/expired.' }),

};

module.exports = MaqrController;
