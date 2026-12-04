const Report = require('../models/report.model');
const { isValidYmdDate } = require('../common/controller-helpers');

exports.getAdmin = async (req, res) => {
  const from = req.query.from, to = req.query.to;
  if (!isValidYmdDate(from) || !isValidYmdDate(to) || from > to) return res.status(400).json({ message: 'Khoảng ngày không hợp lệ' });
  const exclusive = new Date(`${to}T00:00:00`); exclusive.setDate(exclusive.getDate() + 1);
  const end = `${exclusive.getFullYear()}-${String(exclusive.getMonth()+1).padStart(2,'0')}-${String(exclusive.getDate()).padStart(2,'0')}`;
  try { res.json(await Report.getAdmin(`${from} 00:00:00`, `${end} 00:00:00`)); }
  catch (error) { console.error('Report error', error); res.status(500).json({ message: 'Không thể tải báo cáo từ cơ sở dữ liệu' }); }
};
