const db = require('../common/db');
const { buildInsert, buildUpdate } = require('../common/sql-helpers');
const { validateImagePath } = require('../common/image-url');

const groups = ['CARDIO', 'STRENGTH', 'MULTI'];
const statuses = ['ACTIVE', 'MAINTENANCE', 'INACTIVE'];

function validateEquipment(body = {}) {
  const text = (key, max, required = false) => {
    if (body[key] != null && typeof body[key] !== 'string') throw new Error(`${key} phải là chuỗi.`);
    const value = (body[key] || '').trim();
    if ((required && !value) || value.length > max) throw new Error(`${key} không hợp lệ (tối đa ${max} ký tự).`);
    return value;
  };
  const row = {
    MaMay: text('MaMay', 60, true), TenMay: text('TenMay', 150, true),
    NhomMay: text('NhomMay', 20, true), NhomCo: text('NhomCo', 200),
    MoTa: text('MoTa', 5000, true),
    HinhAnh: validateImagePath(body.HinhAnh ?? null, { allowedFolders: ['equipment'] }),
    SoLuong: Number(body.SoLuong), ViTri: text('ViTri', 150), TrangThai: text('TrangThai', 20, true),
  };
  if (!/^[a-zA-Z0-9_-]+$/.test(row.MaMay)) throw new Error('Mã máy chỉ gồm chữ không dấu, số, dấu gạch ngang hoặc gạch dưới.');
  if (!groups.includes(row.NhomMay) || !statuses.includes(row.TrangThai)) throw new Error('Nhóm máy hoặc trạng thái không hợp lệ.');
  if (!Number.isInteger(row.SoLuong) || row.SoLuong < 1 || row.SoLuong > 10000) throw new Error('Số lượng phải là số nguyên từ 1 đến 10.000.');
  return row;
}

module.exports = {
  validateEquipment,
  list: (active, callback) => db.query(
    `SELECT * FROM maytap ${active ? 'WHERE "TrangThai" = \'ACTIVE\'' : ''} ORDER BY "NhomMay", "TenMay", "MayTapID"`,
    callback
  ),
  create: (row, callback) => {
    const { text, values } = buildInsert('maytap', row, { returning: 'MayTapID' });
    db.query(text, values, callback);
  },
  update: (id, row, callback) => {
    const { text, values } = buildUpdate('maytap', row, 'MayTapID', id);
    db.query(text, values, callback);
  },
  remove: (id, callback) => db.query('DELETE FROM maytap WHERE "MayTapID" = $1', [id], callback),
};
