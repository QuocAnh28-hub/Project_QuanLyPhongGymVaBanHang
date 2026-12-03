const DAY_OF_WEEK_LABELS = [
  "Chủ nhật",
  "Thứ 2",
  "Thứ 3",
  "Thứ 4",
  "Thứ 5",
  "Thứ 6",
  "Thứ 7",
];

function parseDateDdMmYyyy(value) {
  const m = String(value || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]) - 1;
  const year = Number(m[3]);
  const dt = new Date(year, month, day);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function formatDateDdMmYyyy(date) {
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function normalizeVietnameseKeepPunct(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\s+/g, " ")
    .trim();
}

function parseMoneyNumber(numStr, unitStr) {
  let cleaned = String(numStr || "").trim().replace(/\s+/g, "");
  if (!cleaned) return null;

  // Xử lý dạng ghép như "1tr5" -> "1.5" + "tr", "1m2" -> "1.2" + "tr"
  const compoundMatch = cleaned.match(/^(\d+)(?:tr|m)(\d)$/i);
  if (compoundMatch) {
    return Number(`${compoundMatch[1]}.${compoundMatch[2]}`) * 1_000_000;
  }

  // Phân tách dấu chấm / phẩy kiểu tiền VNĐ vs số thập phân với đơn vị tr/k
  const unit = String(unitStr || "").toLowerCase();
  if (unit === "tr" || unit === "trieu" || unit === "cu" || unit === "m") {
    cleaned = cleaned.replace(/,/g, ".");
    const val = Number(cleaned);
    return Number.isFinite(val) ? Math.round(val * 1_000_000) : null;
  }
  if (unit === "k" || unit === "nghin" || unit === "ngan") {
    cleaned = cleaned.replace(/,/g, ".");
    const val = Number(cleaned);
    return Number.isFinite(val) ? Math.round(val * 1_000) : null;
  }

  // Nếu không có đơn vị chữ: "500.000" -> 500000
  if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    return Number(cleaned.replace(/\./g, ""));
  }
  cleaned = cleaned.replace(/[^\d]/g, "");
  const val = Number(cleaned);
  return Number.isFinite(val) && val > 0 ? val : null;
}

function extractMoneyValues(rawText) {
  const norm = normalizeVietnameseKeepPunct(rawText);
  const results = [];

  // Dạng "1tr5", "2tr2"
  const compoundRegex = /(\d+(?:tr|m)\d)(?=\s|$|[^\w])/gi;
  let match;
  while ((match = compoundRegex.exec(norm)) !== null) {
    const amount = parseMoneyNumber(match[1], "");
    if (amount) {
      results.push({ amount, index: match.index, end: match.index + match[0].length });
    }
  }

  // Dạng chuẩn: "500k", "1.5 trieu", "1,2 tr", "500.000 d", "400 nghin"
  const moneyRegex = /(\d+(?:[.,]\d+)*)\s*(trieu|tr|nghin|ngan|dong|vnd|cu|k|d|m)(?=\s|$|[^\w])/gi;
  while ((match = moneyRegex.exec(norm)) !== null) {
    const amount = parseMoneyNumber(match[1], match[2]);
    if (amount && amount >= 1000) {
      results.push({ amount, index: match.index, end: match.index + match[0].length });
    }
  }

  // Số lớn không kèm đơn vị chữ (>= 100000, ví dụ 1000000)
  const plainRegex = /(?<![.,\d])(\d{6,9})(?![.,\d])/g;
  while ((match = plainRegex.exec(norm)) !== null) {
    const alreadyCovered = results.some(
      (r) => match.index >= r.index && match.index < r.end
    );
    if (!alreadyCovered) {
      const amount = Number(match[1]);
      if (Number.isFinite(amount)) {
        results.push({ amount, index: match.index, end: match.index + match[0].length });
      }
    }
  }

  return results.sort((a, b) => a.index - b.index);
}

function extractBudgetConstraint(rawText) {
  const norm = normalizeVietnameseKeepPunct(rawText);
  const values = extractMoneyValues(rawText);
  if (!values.length) return null;

  const rangeMatch = norm.match(
    /tu\s+(\d+(?:[.,]\d+)*\s*(?:trieu|tr|nghin|ngan|k|cu|m|d|dong|vnd)?)\s*(?:den|toi|-)\s*(\d+(?:[.,]\d+)*\s*(?:trieu|tr|nghin|ngan|k|cu|m|d|dong|vnd)?)/i
  );
  if (rangeMatch && values.length >= 2) {
    const a = extractMoneyValues(rangeMatch[1])[0]?.amount;
    const b = extractMoneyValues(rangeMatch[2])[0]?.amount;
    if (a && b) {
      return { min: Math.min(a, b), max: Math.max(a, b) };
    }
  }

  // Kiểm tra ngữ cảnh ngay trước mỗi con số tiền
  let min = null;
  let max = null;
  for (const item of values) {
    const prefix = norm.slice(Math.max(0, item.index - 28), item.index);
    if (/(duoi|khong qua|toi da|<=|it hon|tam|khoang|ngan sach|chi co|gia|trong tam)/.test(prefix)) {
      max = max === null ? item.amount : Math.min(max, item.amount);
    } else if (/(tren|toi thieu|it nhat|>=|tu\s+$|hon)/.test(prefix)) {
      min = min === null ? item.amount : Math.max(min, item.amount);
    } else if (values.length === 1 && /ngan sach|gia|tien|mua|don/.test(norm)) {
      // Nếu chỉ hỏi "tổng cộng 2tr" hoặc "có 1 triệu" không rõ hướng
      if (/(co|cam|mang|ngan sach|muon chi|gioi han)/.test(norm)) {
        max = item.amount;
      }
    }
  }

  if (min === null && max === null) return null;
  return { min, max };
}

function extractDurationConstraint(rawText) {
  const norm = normalizeVietnameseKeepPunct(rawText);
  const yearMatch = norm.match(/(\d+)\s*nam\b/);
  if (yearMatch) {
    return { exactMonths: Number(yearMatch[1]) * 12, label: `${Number(yearMatch[1]) * 12} tháng` };
  }
  const monthMatch = norm.match(/(duoi|toi da|tren|tu|it nhat)?\s*(\d+)\s*thang\b/);
  if (monthMatch) {
    const months = Number(monthMatch[2]);
    const qualifier = monthMatch[1] || "";
    if (/duoi|toi da/.test(qualifier)) return { maxMonths: months, label: `tối đa ${months} tháng` };
    if (/tren|tu|it nhat/.test(qualifier)) return { minMonths: months, label: `từ ${months} tháng` };
    return { exactMonths: months, label: `${months} tháng` };
  }
  return null;
}

function extractQuantity(rawText) {
  const norm = normalizeVietnameseKeepPunct(rawText);
  const qtyMatch = norm.match(/mua\s+(\d+)\s*(hop|chai|goi|thung|cai|bo|doi|binh|lan|buoi)?\b/);
  if (qtyMatch) {
    const n = Number(qtyMatch[1]);
    if (n > 0 && n <= 100) return n;
  }
  return 1;
}

function extractTimeConstraint(rawText, now = new Date()) {
  const rawLower = String(rawText || "").toLowerCase();
  const norm = normalizeVietnameseKeepPunct(rawText);
  const targetDays = new Set(); // JS getDay(): 0 CN .. 6 T7
  let targetDateStr = null;

  if (/\bhom nay\b|toi nay|chieu nay|sang nay|hôm nay|tối nay|chiều nay|sáng nay/.test(rawLower + " " + norm)) {
    targetDateStr = formatDateDdMmYyyy(now);
  } else if (/\bngay mai\b|sang mai|chieu mai|toi mai|ngày mai|sáng mai|chiều mai|tối mai/.test(rawLower + " " + norm)) {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    targetDateStr = formatDateDdMmYyyy(tomorrow);
  } else if (/ngay kia|ngày kia|ngày mốt/.test(rawLower + " " + norm)) {
    const dayAfter = new Date(now);
    dayAfter.setDate(dayAfter.getDate() + 2);
    targetDateStr = formatDateDdMmYyyy(dayAfter);
  }

  if (/\bcuoi tuan\b/.test(norm)) {
    targetDays.add(0);
    targetDays.add(6);
  }
  if (/\bthu 2\b|\bthu hai\b/.test(norm)) targetDays.add(1);
  if (/\bthu 3\b|\bthu ba\b/.test(norm)) targetDays.add(2);
  if (/\bthu 4\b|\bthu tu\b/.test(norm)) targetDays.add(3);
  if (/\bthu 5\b|\bthu nam\b/.test(norm)) targetDays.add(4);
  if (/\bthu 6\b|\bthu sau\b/.test(norm)) targetDays.add(5);
  if (/\bthu 7\b|\bthu bay\b/.test(norm)) targetDays.add(6);
  if (/\bchu nhat\b/.test(norm)) targetDays.add(0);

  let minHour = null;
  let maxHour = null;

  const afterHour = norm.match(/(?:sau|tu)\s*(\d{1,2})\s*(?:h|gio)/);
  const beforeHour = norm.match(/(?:truoc|den)\s*(\d{1,2})\s*(?:h|gio)/);
  if (afterHour) minHour = Number(afterHour[1]);
  if (beforeHour) maxHour = Number(beforeHour[1]);

  if (minHour === null && maxHour === null) {
    // Dùng rawLower cho các từ nhạy dấu ("tối" vs "tôi", "sáng" vs "sang") để tránh nhận nhầm
    if (/buổi\s*sáng|sáng\s*nay|sáng\s*mai|buoi\s*sang|sang\s*nay|sang\s*mai|\bsáng\b/.test(rawLower + " " + norm)) {
      minHour = 5;
      maxHour = 12;
    } else if (/buổi\s*trưa|buoi\s*trua|\btrưa\b/.test(rawLower + " " + norm)) {
      minHour = 11;
      maxHour = 14;
    } else if (/buổi\s*chiều|chiều\s*nay|chiều\s*mai|buoi\s*chieu|chieu\s*nay|chieu\s*mai|\bchiều\b/.test(rawLower + " " + norm)) {
      minHour = 12;
      maxHour = 18;
    } else if (/buổi\s*tối|tối\s*nay|tối\s*mai|buoi\s*toi|toi\s*nay|toi\s*mai|\btối\b/.test(rawLower + " " + norm)) {
      minHour = 17;
      maxHour = 23;
    }
  }

  const hasConstraint =
    targetDateStr !== null || targetDays.size > 0 || minHour !== null || maxHour !== null;

  if (!hasConstraint) return null;

  return {
    targetDateStr,
    targetDays,
    minHour,
    maxHour,
    describe() {
      const parts = [];
      if (targetDateStr) parts.push(`ngày ${targetDateStr}`);
      if (targetDays.size) {
        parts.push([...targetDays].map((d) => DAY_OF_WEEK_LABELS[d]).join("/"));
      }
      if (minHour !== null && maxHour !== null) {
        parts.push(`từ ${minHour}h-${maxHour}h`);
      } else if (minHour !== null) {
        parts.push(`từ ${minHour}h trở đi`);
      } else if (maxHour !== null) {
        parts.push(`trước ${maxHour}h`);
      }
      return parts.join(" ");
    },
    matchesShift(shift) {
      if (targetDateStr && shift.NgayLam !== targetDateStr) return false;
      if (targetDays.size > 0) {
        const dt = parseDateDdMmYyyy(shift.NgayLam);
        if (!dt || !targetDays.has(dt.getDay())) return false;
      }
      const startHour = Number(String(shift.GioBatDau || "").split(":")[0]);
      if (!Number.isFinite(startHour)) return false;
      if (minHour !== null && startHour < minHour) return false;
      if (maxHour !== null && startHour >= maxHour) return false;
      return true;
    },
  };
}

function extractBodyMetrics(rawText, profile, normalizeVietnamese) {
  const norm = normalizeVietnameseKeepPunct(rawText);

  let heightCm = null;
  const meterMatch = norm.match(/\b1\s*[m.,]\s*(\d{2})\b/);
  const cmMatch = norm.match(/\b(1[4-9]\d|2[0-1]\d)\s*cm\b/);
  if (meterMatch) {
    heightCm = 100 + Number(meterMatch[1]);
  } else if (cmMatch) {
    heightCm = Number(cmMatch[1]);
  } else if (profile?.ChieuCao) {
    heightCm = Number(profile.ChieuCao);
  }

  let weightKg = null;
  const weightMatch = norm.match(/(?:nang|can nang)?\s*(\d{2,3}(?:[.,]\d)?)\s*(?:kg|can|ky)\b/);
  if (weightMatch) {
    weightKg = Number(weightMatch[1].replace(",", "."));
  } else if (profile?.CanNang) {
    weightKg = Number(profile.CanNang);
  }

  let bmi = null;
  let bmiLabel = null;
  if (heightCm && weightKg && heightCm > 100) {
    const hM = heightCm / 100;
    bmi = Number((weightKg / (hM * hM)).toFixed(1));
    if (bmi < 18.5) bmiLabel = "gầy / thiếu cân (ưu tiên tập kháng lực + dinh dưỡng tăng cơ)";
    else if (bmi < 23) bmiLabel = "cân đối (phù hợp tăng cơ nét hoặc giữ dáng)";
    else if (bmi < 25) bmiLabel = "hơi thừa cân (nên kết hợp tạ + cardio đốt mỡ)";
    else bmiLabel = "thừa cân (nên ưu tiên cardio + tập toàn thân giảm mỡ)";
  }

  const normalizedGoal = normalizeVietnamese(
    rawText + " " + (profile?.MucTieuTheHinh || "")
  );
  let goalTag = "";
  if (/tang co giam mo|vua tang co vua giam mo/.test(normalizedGoal)) goalTag = "Tăng cơ giảm mỡ";
  else if (/giam mo|giam can|dot mo|siết|siet/.test(normalizedGoal)) goalTag = "Giảm mỡ";
  else if (/tang co|tang can|phat trien co/.test(normalizedGoal)) goalTag = "Tăng cơ";
  else if (/giu dang|suc ben|the luc|cardio/.test(normalizedGoal)) goalTag = "Tăng thể lực / giữ dáng";
  else if (profile?.MucTieuTheHinh) goalTag = profile.MucTieuTheHinh;

  return {
    heightCm,
    weightKg,
    bmi,
    bmiLabel,
    goalTag,
    hasBodyData: Boolean(heightCm || weightKg || goalTag),
  };
}

function extractPromoMinSpend(conditionText) {
  const values = extractMoneyValues(conditionText || "");
  return values.length ? values[0].amount : 0;
}

function extractPromoMinMonths(conditionText) {
  const norm = normalizeVietnameseKeepPunct(conditionText || "");
  const m = norm.match(/(\d+)\s*thang/);
  return m ? Number(m[1]) : 0;
}

function calculatePromoDiscount(baseAmount, durationMonths, promo) {
  const amount = Number(baseAmount || 0);
  if (!promo || amount <= 0) {
    return { eligible: false, reason: "Không có dữ liệu áp dụng", discount: 0, finalPrice: amount };
  }
  const minSpend = extractPromoMinSpend(promo.DieuKien);
  const minMonths = extractPromoMinMonths(promo.DieuKien);

  if (minSpend > 0 && amount < minSpend) {
    return {
      eligible: false,
      reason: `Chưa đạt mức tối thiểu theo điều kiện (${promo.DieuKien})`,
      discount: 0,
      finalPrice: amount,
    };
  }
  if (minMonths > 0 && durationMonths > 0 && durationMonths < minMonths) {
    return {
      eligible: false,
      reason: `Chưa đạt thời hạn tối thiểu (${promo.DieuKien})`,
      discount: 0,
      finalPrice: amount,
    };
  }

  let discount = 0;
  if (Number(promo.PhanTramGiam) > 0) {
    discount = Math.round((amount * Number(promo.PhanTramGiam)) / 100);
  } else if (Number(promo.SoTienGiam) > 0) {
    discount = Math.min(amount, Number(promo.SoTienGiam));
  }

  return {
    eligible: true,
    reason: promo.DieuKien || "Đủ điều kiện áp dụng",
    discount,
    finalPrice: Math.max(0, amount - discount),
  };
}

function resolvePackagesFromTextOrHistory(text, packages, history, memberships, normalizeVietnamese) {
  const findMatchesInString = (str) => {
    const normStr = normalizeVietnamese(str);
    return packages.filter((pkg) => {
      const fullName = normalizeVietnamese(pkg.TenGoi);
      if (fullName && normStr.includes(fullName)) return true;
      const distinctiveWords = fullName
        .split(" ")
        .filter((w) => w.length > 2 && w !== "goi" && w !== "tap");
      return (
        distinctiveWords.length > 0 &&
        distinctiveWords.every((w) => normStr.includes(w))
      );
    });
  };

  const direct = findMatchesInString(text);
  if (direct.length) return direct;

  if (/goi hien tai|goi cua toi|goi dang dung|goi toi dang/.test(text) && memberships?.length) {
    const currentPkgName = normalizeVietnamese(memberships[0].TenGoi);
    const matchedCurrent = packages.filter(
      (p) => normalizeVietnamese(p.TenGoi) === currentPkgName
    );
    if (matchedCurrent.length) return matchedCurrent;
  }

  if (/goi thu\s*(\d)|goi dau|goi so\s*(\d)/.test(text)) {
    const m = text.match(/(?:goi thu|goi so)\s*(\d)/);
    const idx = m ? Number(m[1]) - 1 : 0;
    if (packages[idx]) return [packages[idx]];
  }

  if (/goi do|goi nay|goi tren|goi vua noi|hai goi do/.test(text) && Array.isArray(history)) {
    for (const msg of [...history].reverse()) {
      const found = findMatchesInString(msg.text || "");
      if (found.length) return found;
    }
  }

  return [];
}

function resolvePromoFromTextOrHistory(text, promos, history, normalizeVietnamese) {
  if (!promos.length) return null;
  for (const p of promos) {
    const code = normalizeVietnamese(p.MaKhuyenMai);
    if (code && text.includes(code)) return p;
  }
  if (/ma do|voucher do|ma tren|ma giam gia do|ma uu dai do/.test(text) && Array.isArray(history)) {
    for (const msg of [...history].reverse()) {
      const normMsg = normalizeVietnamese(msg.text || "");
      const matched = promos.find((p) => {
        const code = normalizeVietnamese(p.MaKhuyenMai);
        return code && normMsg.includes(code);
      });
      if (matched) return matched;
    }
  }
  return null;
}

function summarizePackageDurations(pkg, formatMoney) {
  return pkg.ThoiHan.map((d) => {
    const bonusText = d.ThangTang > 0 ? ` (+${d.ThangTang} tháng tặng)` : "";
    return `${d.SoThang} tháng${bonusText}: ${formatMoney(d.GiaBan)}`;
  }).join("; ");
}

function pickDurationForPackage(pkg, durationConstraint, budget) {
  const tiers = pkg.ThoiHan || [];
  let filtered = tiers.filter((t) => {
    if (budget?.max && t.GiaBan > budget.max) return false;
    if (budget?.min && t.GiaBan < budget.min) return false;
    if (durationConstraint?.exactMonths) {
      return (
        t.SoThang === durationConstraint.exactMonths ||
        t.TongThang === durationConstraint.exactMonths
      );
    }
    if (durationConstraint?.maxMonths && t.SoThang > durationConstraint.maxMonths) return false;
    if (durationConstraint?.minMonths && t.TongThang < durationConstraint.minMonths) return false;
    return true;
  });

  if (filtered.length) {
    return filtered[filtered.length - 1];
  }
  return tiers[0] || null;
}

function getConcisePrivileges(pkg, maxItems = 4) {
  const list =
    Array.isArray(pkg.QuyenLoiNgan) && pkg.QuyenLoiNgan.length
      ? pkg.QuyenLoiNgan
      : (pkg.QuyenLoi || []).map((q) => String(q).replace(/\s*\([^)]*\)/g, "").trim());
  if (!list.length) return "";
  if (list.length <= maxItems) return list.join(", ");
  return `${list.slice(0, maxItems).join(", ")} (+${list.length - maxItems} quyền lợi khác)`;
}

function solvePackageComparison({
  targetPackages,
  allPackages,
  durationConstraint,
  budget,
  promos,
  formatMoney,
}) {
  // Trường hợp so sánh 2+ gói khác nhau
  if (targetPackages.length >= 2) {
    const [a, b] = targetPackages;
    const tierA = pickDurationForPackage(a, durationConstraint, budget);
    const tierB = pickDurationForPackage(b, durationConstraint, budget);

    const rateA = tierA ? Math.round(tierA.GiaBan / Math.max(1, tierA.TongThang)) : 0;
    const rateB = tierB ? Math.round(tierB.GiaBan / Math.max(1, tierB.TongThang)) : 0;

    const privA = new Set(a.QuyenLoiNgan || a.QuyenLoi || []);
    const privB = new Set(b.QuyenLoiNgan || b.QuyenLoi || []);
    const onlyA = [...privA].filter((x) => !privB.has(x));
    const onlyB = [...privB].filter((x) => !privA.has(x));

    const lines = [
      `So sánh ${a.TenGoi} và ${b.TenGoi}:`,
      `- ${a.TenGoi}: ${summarizePackageDurations(a, formatMoney)}${rateA ? ` (~${formatMoney(rateA)}/tháng)` : ""}`,
      `  Quyền lợi: ${(a.QuyenLoi || []).join(", ") || a.MoTa || "Tiêu chuẩn"}`,
      `- ${b.TenGoi}: ${summarizePackageDurations(b, formatMoney)}${rateB ? ` (~${formatMoney(rateB)}/tháng)` : ""}`,
      `  Quyền lợi: ${(b.QuyenLoi || []).join(", ") || b.MoTa || "Tiêu chuẩn"}`,
    ];

    if (onlyB.length || onlyA.length) {
      const diffParts = [];
      if (onlyA.length) diffParts.push(`${a.TenGoi} có thêm: ${onlyA.join(", ")}`);
      if (onlyB.length) diffParts.push(`${b.TenGoi} có thêm: ${onlyB.join(", ")}`);
      lines.push(`- Điểm khác biệt chính: ${diffParts.join("; ")}.`);
    }

    if (rateA && rateB) {
      const cheaperRatePkg = rateA <= rateB ? a.TenGoi : b.TenGoi;
      lines.push(
        `- Chi phí theo tháng: ${cheaperRatePkg} tối ưu đơn giá/tháng hơn (${formatMoney(Math.min(rateA, rateB))} so với ${formatMoney(Math.max(rateA, rateB))}/tháng).`
      );
    }

    return lines.join("\n");
  }

  // Nếu có bộ lọc ngân sách/thời hạn nhưng chưa chỉ định tên gói cụ thể
  if (!targetPackages.length && (budget || durationConstraint)) {
    const filtered = allPackages.filter((pkg) =>
      pkg.ThoiHan.some((t) => {
        if (budget?.max && t.GiaBan > budget.max) return false;
        if (budget?.min && t.GiaBan < budget.min) return false;
        if (durationConstraint?.exactMonths && t.SoThang !== durationConstraint.exactMonths) return false;
        return true;
      })
    );
    if (filtered.length >= 2) {
      return solvePackageComparison({
        targetPackages: [filtered[0], filtered[filtered.length - 1]],
        allPackages: filtered,
        durationConstraint,
        budget,
        promos,
        formatMoney,
      });
    }
  }

  // Trường hợp so sánh các mức thời hạn trong cùng 1 gói hoặc toàn hệ thống
  const pkg = targetPackages[0] || allPackages[0];
  if (!pkg) return "Hiện chưa có dữ liệu gói tập để so sánh.";

  if (pkg.ThoiHan.length >= 2) {
    const sorted = [...pkg.ThoiHan].sort((x, y) => x.SoThang - y.SoThang);
    const lines = sorted.map((t) => {
      const perMonth = Math.round(t.GiaBan / Math.max(1, t.TongThang));
      return `- Gói ${t.SoThang} tháng${t.ThangTang ? ` (+${t.ThangTang} tặng = ${t.TongThang} tháng)` : ""}: ${formatMoney(t.GiaBan)} (~${formatMoney(perMonth)}/tháng)`;
    });
    const bestTier = sorted.reduce((best, cur) =>
      cur.GiaBan / Math.max(1, cur.TongThang) < best.GiaBan / Math.max(1, best.TongThang)
        ? cur
        : best
    );
    lines.push(
      `- Kết luận: Mức ${bestTier.SoThang} tháng${bestTier.ThangTang ? ` (+${bestTier.ThangTang} tặng)` : ""} tối ưu chi phí nhất (~${formatMoney(Math.round(bestTier.GiaBan / Math.max(1, bestTier.TongThang)))}/tháng).`
    );
    return `So sánh các thời hạn của ${pkg.TenGoi}:\n${lines.join("\n")}`;
  }

  if (allPackages.length >= 2) {
    return solvePackageComparison({
      targetPackages: [allPackages[0], allPackages[allPackages.length - 1]],
      allPackages,
      durationConstraint,
      budget,
      promos,
      formatMoney,
    });
  }

  return `Thông tin ${pkg.TenGoi}: ${summarizePackageDurations(pkg, formatMoney)}`;
}

function solvePrivilegeQuery({
  text,
  targetPackages,
  allPackages,
  memberships,
  budget,
  durationConstraint,
  normalizeVietnamese,
  formatMoney,
}) {
  const privilegeKeywords = [
    { key: "xong hoi", label: "xông hơi", regex: /xong hoi|sauna/ },
    { key: "pt", label: "tập cùng PT", regex: /\bpt\b|huan luyen vien|kem cap/ },
    { key: "tu do", label: "tủ đồ cá nhân", regex: /tu do|locker/ },
    { key: "gui xe", label: "gửi xe", regex: /gui xe|bai xe/ },
    { key: "inbody", label: "đo chỉ số InBody", regex: /inbody|do chi so/ },
    { key: "khan", label: "khăn / nước", regex: /khan|nuoc uong/ },
  ];

  const askedPrivs = privilegeKeywords.filter((p) => p.regex.test(text));
  const askedPriv = askedPrivs[0] || null;
  const isPersonal = /cua toi|toi dang|toi co|minh dang|hien tai|goi nay|goi do/.test(text);

  if (isPersonal && targetPackages.length) {
    const pkg = targetPackages[0];
    const benefitsText = normalizeVietnamese((pkg.QuyenLoi || []).join(" ") + " " + pkg.MoTa);
    if (askedPriv) {
      const included = benefitsText.includes(askedPriv.key);
      const exactBenefit = (pkg.QuyenLoi || []).find((q) =>
        normalizeVietnamese(q).includes(askedPriv.key)
      );
      const pkgDisplay = /^gói\s+/i.test(pkg.TenGoi) ? pkg.TenGoi : `gói ${pkg.TenGoi}`;
      return [
        included
          ? `Có, ${pkgDisplay} hiện bao gồm quyền lợi ${askedPriv.label}${exactBenefit ? ` (${exactBenefit})` : ""}.`
          : `Chưa thấy quyền lợi ${askedPriv.label} trong danh sách quyền lợi của ${pkgDisplay}.`,
        getConcisePrivileges(pkg, 6)
          ? `- Quyền lợi chính của ${pkg.TenGoi}: ${getConcisePrivileges(pkg, 6)}`
          : `- Mô tả gói: ${pkg.MoTa || "Quyền lợi tập luyện tiêu chuẩn"}`,
      ].join("\n");
    }

    return [
      `Quyền lợi của ${pkg.TenGoi}:`,
      ...(pkg.QuyenLoi?.length
        ? pkg.QuyenLoi.map((q) => `- ${q}`)
        : [`- ${pkg.MoTa || "Sử dụng khu vực tập tiêu chuẩn"}`]),
    ].join("\n");
  }

  if (isPersonal && !memberships?.length) {
    return "Tài khoản của bạn hiện chưa đăng ký gói tập nào nên chưa có quyền lợi hội viên kèm theo.";
  }

  if (askedPrivs.length) {
    const matchesPriv = allPackages.filter((pkg) => {
      const combined = normalizeVietnamese((pkg.QuyenLoi || []).join(" ") + " " + pkg.MoTa);
      return askedPrivs.some((ap) => combined.includes(ap.key));
    });

    if (!matchesPriv.length) {
      return `Hiện chưa thấy gói tập nào ghi nhận quyền lợi "${askedPriv.label}" trong danh mục đang mở bán.`;
    }

    const filteredWithBudget = matchesPriv
      .map((pkg) => {
        const tiers = pkg.ThoiHan.filter((t) => {
          if (budget?.max && t.GiaBan > budget.max) return false;
          if (budget?.min && t.GiaBan < budget.min) return false;
          if (durationConstraint?.exactMonths && t.SoThang !== durationConstraint.exactMonths) {
            return false;
          }
          return true;
        });
        return { pkg, tiers };
      })
      .filter((x) => x.tiers.length > 0);

    const labelSummary = askedPrivs.map((p) => p.label).join(" / ");
    if ((budget || durationConstraint) && !filteredWithBudget.length) {
      const cheapestMatch = matchesPriv
        .flatMap((p) => p.ThoiHan.map((t) => ({ TenGoi: p.TenGoi, ...t })))
        .sort((a, b) => a.GiaBan - b.GiaBan)[0];
      return [
        `Không có gói tập nào có quyền lợi ${labelSummary} phù hợp điều kiện ngân sách/thời hạn bạn nêu.`,
        cheapestMatch
          ? `- Gói có ${labelSummary} giá thấp nhất hiện tại: ${cheapestMatch.TenGoi} (${cheapestMatch.SoThang} tháng: ${formatMoney(cheapestMatch.GiaBan)}).`
          : "",
      ]
        .filter(Boolean)
        .join("\n");
    }

    const listToShow = filteredWithBudget.length
      ? filteredWithBudget
      : matchesPriv.map((pkg) => ({ pkg, tiers: pkg.ThoiHan }));

    const lines = listToShow.slice(0, 5).map(({ pkg, tiers }) => {
      const tierStr = tiers
        .map((d) => `${d.SoThang} tháng${d.ThangTang ? ` (+${d.ThangTang} tặng)` : ""}: ${formatMoney(d.GiaBan)}`)
        .join("; ");
      return `- ${pkg.TenGoi} (${tierStr}): ${getConcisePrivileges(pkg, 4)}`;
    });
    return `Các gói tập phù hợp có kèm ${labelSummary}:\n${lines.join("\n")}`;
  }

  return null;
}

function solveDiscountOrPriceCalculation({
  text,
  rawMessage,
  targetPackages,
  allPackages,
  durationConstraint,
  promos,
  products,
  history,
  normalizeVietnamese,
  formatMoney,
}) {
  const promo =
    resolvePromoFromTextOrHistory(text, promos, history, normalizeVietnamese) || promos[0] || null;
  const qty = extractQuantity(rawMessage);
  const directMoney = extractMoneyValues(rawMessage);

  // 1. Nếu khách nhắc sản phẩm + số lượng hoặc áp mã vào sản phẩm
  const matchedProduct = products.find((p) =>
    text.includes(normalizeVietnamese(p.TenSanPham))
  ) || products.find((p) => {
    const words = normalizeVietnamese(p.TenSanPham).split(" ").filter((w) => w.length > 2);
    return words.length && words.some((w) => text.includes(w));
  });

  if (matchedProduct && (/san pham|mua|hop|chai|don hang/.test(text) || !targetPackages.length)) {
    const total = Number(matchedProduct.GiaBan || 0) * qty;
    const calc = promo ? calculatePromoDiscount(total, 0, promo) : null;
    const lines = [
      `Tạm tính ${qty} x ${matchedProduct.TenSanPham}: ${formatMoney(total)} (${formatMoney(matchedProduct.GiaBan)}/${matchedProduct.DonViTinh || "sp"}).`,
    ];
    if (promo && calc) {
      if (calc.eligible) {
        lines.push(
          `- Áp mã ${promo.MaKhuyenMai}: giảm ${formatMoney(calc.discount)} -> Còn phải trả ${formatMoney(calc.finalPrice)}.`
        );
      } else {
        lines.push(`- Mã ${promo.MaKhuyenMai} chưa áp dụng được: ${calc.reason}.`);
      }
    }
    return lines.join("\n");
  }

  // 2. Nếu khách đưa thẳng một mức giá đơn ("đơn 500k áp mã QA10")
  if (!targetPackages.length && directMoney.length && promo) {
    const base = directMoney[0].amount;
    const calc = calculatePromoDiscount(base, durationConstraint?.exactMonths || 0, promo);
    return calc.eligible
      ? `Với mức ${formatMoney(base)}, khi áp mã ${promo.MaKhuyenMai} (giảm ${promo.PhanTramGiam ? `${promo.PhanTramGiam}%` : formatMoney(promo.SoTienGiam)}), bạn được giảm ${formatMoney(calc.discount)} -> Còn ${formatMoney(calc.finalPrice)}.`
      : `Với mức ${formatMoney(base)}, mã ${promo.MaKhuyenMai} chưa áp dụng được (${calc.reason}).`;
  }

  // 3. Nếu tính theo gói tập (giá mỗi tháng, tiết kiệm, hoặc áp mã giảm giá)
  const pkg = targetPackages[0] || allPackages[0];
  if (!pkg) return null;

  const tier = pickDurationForPackage(pkg, durationConstraint, null);
  if (!tier) return null;

  const perMonth = Math.round(tier.GiaBan / Math.max(1, tier.TongThang));
  const lines = [
    `Chi tiết chi phí ${pkg.TenGoi} (${tier.SoThang} tháng${tier.ThangTang ? ` + ${tier.ThangTang} tháng tặng = ${tier.TongThang} tháng` : ""}):`,
    `- Giá niêm yết: ${formatMoney(tier.GiaBan)} (~${formatMoney(perMonth)}/tháng).`,
  ];

  if (tier.GiaGoc > tier.GiaBan) {
    lines.push(`- Tiết kiệm so với giá gốc (${formatMoney(tier.GiaGoc)}): ${formatMoney(tier.GiaGoc - tier.GiaBan)}.`);
  }

  if (promo && /\bma\b|\bvoucher\b|giam gia|khuyen mai|uu dai/.test(text)) {
    const calc = calculatePromoDiscount(tier.GiaBan, tier.SoThang, promo);
    if (calc.eligible) {
      const afterPerMonth = Math.round(calc.finalPrice / Math.max(1, tier.TongThang));
      lines.push(
        `- Sau khi áp mã ${promo.MaKhuyenMai} (${promo.TenKhuyenMai}): giảm ${formatMoney(calc.discount)} -> Còn ${formatMoney(calc.finalPrice)} (~${formatMoney(afterPerMonth)}/tháng).`
      );
    } else {
      lines.push(`- Mã ${promo.MaKhuyenMai} chưa đủ điều kiện áp dụng cho lựa chọn này (${calc.reason}).`);
    }
  }

  return lines.join("\n");
}

function solvePackageExtremum(packages, text, budget, durationConstraint, formatMoney) {
  if (!packages.length) return "Hiện chưa có dữ liệu gói tập đang hoạt động.";

  // Nhiều quyền lợi nhất / đầy đủ nhất / cao cấp nhất về dịch vụ
  if (/nhieu quyen loi|day du nhat|nhieu dich vu/.test(text)) {
    const scored = packages
      .map((pkg) => ({
        pkg,
        privCount: (pkg.QuyenLoiNgan || pkg.QuyenLoi || []).length,
        maxPrice: Math.max(...pkg.ThoiHan.map((t) => Number(t.GiaBan || 0))),
      }))
      .sort((a, b) => b.privCount - a.privCount || b.maxPrice - a.maxPrice);
    const top = scored[0];
    return [
      `Gói có nhiều quyền lợi nhất hiện tại là ${top.pkg.TenGoi} (${top.privCount} quyền lợi):`,
      `- Thời hạn & giá: ${summarizePackageDurations(top.pkg, formatMoney)}`,
      top.privCount ? `- Quyền lợi: ${getConcisePrivileges(top.pkg, 6)}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }

  let flattened = packages.flatMap((pkg) =>
    pkg.ThoiHan.map((d) => ({
      TenGoi: pkg.TenGoi,
      QuyenLoiNgan: pkg.QuyenLoiNgan,
      QuyenLoi: pkg.QuyenLoi,
      ...d,
    }))
  );

  // Tôn trọng bộ lọc ngân sách / số tháng nếu người dùng hỏi kết hợp (vd: "gói 3 tháng nào đắt nhất")
  if (budget || durationConstraint) {
    const constrained = flattened.filter((t) => {
      if (budget?.max && t.GiaBan > budget.max) return false;
      if (budget?.min && t.GiaBan < budget.min) return false;
      if (durationConstraint?.exactMonths && t.SoThang !== durationConstraint.exactMonths) return false;
      if (durationConstraint?.maxMonths && t.SoThang > durationConstraint.maxMonths) return false;
      if (durationConstraint?.minMonths && t.TongThang < durationConstraint.minMonths) return false;
      return true;
    });
    if (constrained.length) flattened = constrained;
  }

  const formatTierLine = (x) =>
    `- ${x.TenGoi} (${x.SoThang} tháng${x.ThangTang ? ` + ${x.ThangTang} tháng tặng` : ""}): ${formatMoney(x.GiaBan)}${
      x.QuyenLoiNgan?.length ? ` · Quyền lợi: ${getConcisePrivileges(x, 3)}` : ""
    }`;

  if (/moi thang dat nhat|moi thang cao nhat|don gia cao nhat/.test(text)) {
    const maxRate = Math.max(...flattened.map((x) => x.GiaBan / Math.max(1, x.TongThang)));
    const matches = flattened.filter(
      (x) => Math.abs(x.GiaBan / Math.max(1, x.TongThang) - maxRate) < 1
    );
    return `Lựa chọn có đơn giá mỗi tháng cao nhất (~${formatMoney(Math.round(maxRate))}/tháng):\n${matches.map(formatTierLine).join("\n")}`;
  }

  if (/moi thang re nhat|chia theo thang re nhat|gia\/thang thap nhat|don gia thap nhat/.test(text)) {
    const sorted = [...flattened].sort(
      (a, b) => a.GiaBan / Math.max(1, a.TongThang) - b.GiaBan / Math.max(1, b.TongThang)
    );
    const best = sorted[0];
    const perMonth = Math.round(best.GiaBan / Math.max(1, best.TongThang));
    return `Tính theo đơn giá/tháng, lựa chọn tiết kiệm nhất là ${best.TenGoi} (${best.SoThang} tháng${best.ThangTang ? ` + ${best.ThangTang} tháng tặng` : ""}): ${formatMoney(best.GiaBan)}, tương đương ${formatMoney(perMonth)}/tháng.`;
  }

  if (/dat nhat|mac nhat|dat do nhat|cao nhat|gia cao nhat|nhieu tien nhat|vip nhat|xin nhat|cao cap nhat/.test(text)) {
    const maxPrice = Math.max(...flattened.map((x) => x.GiaBan));
    const matches = flattened.filter((x) => x.GiaBan === maxPrice);
    return `Gói tập có mức giá cao nhất (đắt nhất) hiện tại là ${formatMoney(maxPrice)}:\n${matches.map(formatTierLine).join("\n")}`;
  }

  if (/re nhat|thap nhat|it tien nhat|gia mem nhat/.test(text)) {
    const minPrice = Math.min(...flattened.map((x) => x.GiaBan));
    const matches = flattened.filter((x) => x.GiaBan === minPrice);
    return `Gói tập có mức giá thấp nhất (rẻ nhất) hiện tại là ${formatMoney(minPrice)}:\n${matches.map(formatTierLine).join("\n")}`;
  }

  if (/ngan nhat|it thang nhat/.test(text)) {
    const minMonths = Math.min(...flattened.map((x) => x.SoThang));
    const matches = flattened.filter((x) => x.SoThang === minMonths);
    return `Các gói tập có thời hạn ngắn nhất (${minMonths} tháng):\n${matches.map(formatTierLine).join("\n")}`;
  }

  if (/tang nhieu thang|thang tang cao nhat|nhieu thang tang/.test(text)) {
    const maxBonus = Math.max(...flattened.map((x) => x.ThangTang));
    if (maxBonus <= 0) return "Hiện tại các gói tập đang mở bán chưa có tháng tặng kèm.";
    const matches = flattened.filter((x) => x.ThangTang === maxBonus);
    return `Các gói được tặng nhiều tháng nhất (${maxBonus} tháng):\n${matches.map(formatTierLine).join("\n")}`;
  }

  const includeBonus = /tong thoi gian|ca thang tang|tinh ca tang/.test(text);
  const metric = (x) => (includeBonus ? x.TongThang : x.SoThang);
  const maxMonths = Math.max(...flattened.map(metric));
  const matches = flattened.filter((x) => metric(x) === maxMonths);
  return `Gói có ${includeBonus ? "tổng thời gian sử dụng" : "thời hạn đăng ký"} dài nhất là ${maxMonths} tháng:\n${matches.map(formatTierLine).join("\n")}`;
}

function solvePackagesRecommendation({
  text,
  budget,
  durationConstraint,
  bodyMetrics,
  promos,
  packages,
  wantsPromos,
  normalizeVietnamese,
  formatMoney,
}) {
  if (!packages.length) return "Hiện chưa có gói tập nào đang mở bán.";

  // Tạo danh sách các gói + thời hạn đã lọc theo ngân sách / thời hạn
  const matches = [];
  for (const pkg of packages) {
    const matchingTiers = pkg.ThoiHan.filter((t) => {
      if (budget?.max && t.GiaBan > budget.max) return false;
      if (budget?.min && t.GiaBan < budget.min) return false;
      if (durationConstraint?.exactMonths) {
        return (
          t.SoThang === durationConstraint.exactMonths ||
          t.TongThang === durationConstraint.exactMonths
        );
      }
      if (durationConstraint?.maxMonths && t.SoThang > durationConstraint.maxMonths) return false;
      if (durationConstraint?.minMonths && t.TongThang < durationConstraint.minMonths) return false;
      return true;
    });
    if (matchingTiers.length) {
      matches.push({ pkg, tiers: matchingTiers });
    }
  }

  const filterNote = [
    budget?.max ? `ngân sách tối đa ${formatMoney(budget.max)}` : "",
    budget?.min ? `từ ${formatMoney(budget.min)}` : "",
    durationConstraint?.label ? `thời hạn ${durationConstraint.label}` : "",
  ]
    .filter(Boolean)
    .join(", ");

  if ((budget || durationConstraint) && !matches.length) {
    const allTiers = packages.flatMap((pkg) =>
      pkg.ThoiHan.map((t) => ({ TenGoi: pkg.TenGoi, QuyenLoi: pkg.QuyenLoi, ...t }))
    );
    const closest = [...allTiers].sort((a, b) => a.GiaBan - b.GiaBan)[0];
    return [
      `Hiện tại không có gói tập nào khớp hoàn toàn điều kiện (${filterNote}).`,
      closest
        ? `- Gói có chi phí thấp nhất gần yêu cầu: ${closest.TenGoi} (${closest.SoThang} tháng): ${formatMoney(closest.GiaBan)}.`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
  }

  const activeList = matches.length
    ? matches
    : packages.map((pkg) => ({ pkg, tiers: pkg.ThoiHan }));

  const wantsPtOrVip = /tang co|giam mo|pt|xong hoi|vip|day du|chuyen sau/.test(text);
  const scored = [...activeList].sort((a, b) => {
    const aText = normalizeVietnamese(`${a.pkg.TenGoi} ${a.pkg.MoTa} ${(a.pkg.QuyenLoi || []).join(" ")}`);
    const bText = normalizeVietnamese(`${b.pkg.TenGoi} ${b.pkg.MoTa} ${(b.pkg.QuyenLoi || []).join(" ")}`);
    const aBonus = wantsPtOrVip && /(pt|xong hoi|vip|platinum)/.test(aText) ? 1 : 0;
    const bBonus = wantsPtOrVip && /(pt|xong hoi|vip|platinum)/.test(bText) ? 1 : 0;
    if (aBonus !== bBonus) return bBonus - aBonus;
    return a.tiers[0].GiaBan - b.tiers[0].GiaBan;
  });

  const shown = scored.slice(0, 4);
  const headerParts = [];
  if (bodyMetrics?.goalTag) {
    const statText =
      bodyMetrics.bmi ? ` (BMI ${bodyMetrics.bmi} - ${bodyMetrics.bmiLabel})` : "";
    headerParts.push(`Dựa theo mục tiêu "${bodyMetrics.goalTag}"${statText}`);
  }
  if (filterNote) headerParts.push(`với điều kiện ${filterNote}`);

  const header = headerParts.length
    ? `${headerParts.join(" ")}, ${shown.length} lựa chọn phù hợp nhất tại QA-Gym:`
    : `QA-Gym hiện có ${scored.length} gói tập (gợi ý ${shown.length} gói tiêu biểu):`;

  const promo = promos[0] || null;
  const lines = shown.map(({ pkg, tiers }, idx) => {
    const tierDesc = tiers
      .map((d) => {
        const bonus = d.ThangTang > 0 ? ` (+${d.ThangTang} tháng tặng)` : "";
        let extra = "";
        if (wantsPromos && promo) {
          const c = calculatePromoDiscount(d.GiaBan, d.SoThang, promo);
          if (c.eligible) extra = ` -> còn ${formatMoney(c.finalPrice)} với mã ${promo.MaKhuyenMai}`;
        }
        return `${d.SoThang} tháng${bonus}: ${formatMoney(d.GiaBan)}${extra}`;
      })
      .join("; ");
    const concisePriv = getConcisePrivileges(pkg, 3);
    const benefits = concisePriv ? `\n  Quyền lợi: ${concisePriv}` : "";
    return `${idx + 1}. ${pkg.TenGoi}\n  Thời hạn & giá: ${tierDesc}${benefits}`;
  });

  return `${header}\n${lines.join("\n")}`;
}

function solveTrainersQuery({
  text,
  budget,
  timeFilter,
  bodyMetrics,
  trainers,
  history,
  normalizeVietnamese,
  formatMoney,
}) {
  if (!trainers.length) return "Hiện tại phòng tập chưa có huấn luyện viên nào đang hoạt động.";

  // Nếu khách hỏi nối tiếp về "PT đó"
  let candidateTrainers = trainers;
  if (/pt do|huan luyen vien do|nguoi do|anh do/.test(text) && Array.isArray(history)) {
    for (const msg of [...history].reverse()) {
      const normMsg = normalizeVietnamese(msg.text || "");
      const referenced = trainers.filter((t) =>
        normMsg.includes(normalizeVietnamese(t.HoTen))
      );
      if (referenced.length) {
        candidateTrainers = referenced;
        break;
      }
    }
  }

  // Lọc theo chuyên môn / tên
  const focusTokens = text
    .split(" ")
    .filter(
      (w) =>
        w.length > 2 &&
        ![
          "phong", "tap", "gym", "huan", "luyen", "vien", "coach", "lich", "trong",
          "ranh", "ngay", "buoi", "chieu", "sang", "trua", "toi", "thue", "gia",
          "duoi", "tren", "khoang", "trieu", "nghin", "dong", "nao", "khong", "cho",
          "minh", "toi", "chuyen", "muc", "tieu", "cuoi", "tuan", "hom", "nay", "mai",
        ].includes(w)
    );

  let matchedSpec = candidateTrainers.filter((pt) => {
    const spec = normalizeVietnamese(`${pt.HoTen} ${pt.ChuyenMon}`);
    return focusTokens.some((w) => spec.includes(w));
  });
  if (!matchedSpec.length && bodyMetrics?.goalTag) {
    const goalTokens = normalizeVietnamese(bodyMetrics.goalTag)
      .split(" ")
      .filter((w) => w.length > 2);
    matchedSpec = candidateTrainers.filter((pt) => {
      const spec = normalizeVietnamese(pt.ChuyenMon);
      return goalTokens.some((w) => spec.includes(w));
    });
  }
  if (!matchedSpec.length) matchedSpec = candidateTrainers;

  // Lọc theo ngân sách thuê PT
  let matchedBudget = matchedSpec.filter((pt) => {
    if (budget?.max && pt.GiaThue > budget.max) return false;
    if (budget?.min && pt.GiaThue < budget.min) return false;
    return true;
  });

  if (budget && !matchedBudget.length) {
    const cheapestPt = [...candidateTrainers].sort((a, b) => a.GiaThue - b.GiaThue)[0];
    return `Hiện chưa có PT nào mức giá ${budget.max ? `từ ${formatMoney(budget.max)} trở xuống` : `từ ${formatMoney(budget.min)} trở lên`}. PT có mức phí thấp nhất hiện tại là ${cheapestPt.HoTen} (${cheapestPt.ChuyenMon}, ${formatMoney(cheapestPt.GiaThue)}/buổi).`;
  }

  // Câu hỏi cực trị về PT: đắt nhất, rẻ nhất, kinh nghiệm nhất
  if (/dat nhat|mac nhat|cao nhat|re nhat|thap nhat|kinh nghiem nhat|lau nam nhat|gioi nhat/.test(text)) {
    let picked = matchedBudget[0];
    let title = "Huấn luyện viên phù hợp";
    if (/dat nhat|mac nhat|cao nhat/.test(text)) {
      picked = [...matchedBudget].sort((a, b) => b.GiaThue - a.GiaThue)[0];
      title = "PT có mức phí thuê cao nhất";
    } else if (/re nhat|thap nhat/.test(text)) {
      picked = [...matchedBudget].sort((a, b) => a.GiaThue - b.GiaThue)[0];
      title = "PT có mức phí thuê thấp nhất";
    } else if (/kinh nghiem nhat|lau nam nhat|gioi nhat/.test(text)) {
      picked = [...matchedBudget].sort((a, b) => Number(b.KinhNghiem || 0) - Number(a.KinhNghiem || 0))[0];
      title = "PT nhiều kinh nghiệm nhất";
    }
    const slots = picked.LichTrongGanNhat?.slice(0, 3).join(", ") || "Chưa có ca trống mới";
    return `${title} là ${picked.HoTen} (${picked.ChuyenMon || "Đa năng"}, ${picked.KinhNghiem || 0} năm kinh nghiệm): ${formatMoney(picked.GiaThue)}/buổi · Ca trống: ${slots}`;
  }

  const formatSlot = (s) => `${s.NgayLam} (${s.GioBatDau}-${s.GioKetThuc})`;

  // Lọc theo khung giờ / ngày (hôm nay, ngày mai, cuối tuần, sau 17h, buổi tối...)
  if (timeFilter) {
    const withMatchedSlots = matchedBudget
      .map((pt) => {
        const detailShifts = pt.LichTrongChiTiet || [];
        const matchedShifts = detailShifts.filter((s) => timeFilter.matchesShift(s));
        return { pt, matchedShifts };
      })
      .filter((item) => item.matchedShifts.length > 0);

    if (withMatchedSlots.length) {
      const lines = withMatchedSlots.slice(0, 5).map(({ pt, matchedShifts }) => {
        const slotText = matchedShifts.slice(0, 4).map(formatSlot).join(", ");
        return `- ${pt.HoTen} (${pt.ChuyenMon || "Đa năng"}, ${pt.KinhNghiem || 0} năm KN): ${formatMoney(pt.GiaThue)}/buổi · Ca trống khớp lịch: ${slotText}`;
      });
      return `PT phù hợp và còn lịch trống vào ${timeFilter.describe()}:\n${lines.join("\n")}`;
    }

    const altLines = matchedBudget.slice(0, 4).map((pt) => {
      const nearest = pt.LichTrongGanNhat?.slice(0, 3).join(", ") || "Chưa có ca trống mới";
      return `- ${pt.HoTen} (${pt.ChuyenMon}, ${formatMoney(pt.GiaThue)}/buổi) · Ca trống gần nhất: ${nearest}`;
    });
    return `Hiện chưa có ca PT trống đúng khung ${timeFilter.describe()}. Bạn có thể tham khảo các ca trống gần nhất của PT phù hợp:\n${altLines.join("\n")}`;
  }

  const lines = matchedBudget.slice(0, 5).map((pt) => {
    const slots = pt.LichTrongGanNhat?.length
      ? pt.LichTrongGanNhat.slice(0, 3).join(", ")
      : "Chưa có ca trống mới";
    return `- ${pt.HoTen} (${pt.ChuyenMon || "Đa năng"}, ${pt.KinhNghiem || 0} năm KN): ${formatMoney(pt.GiaThue)}/buổi · Ca trống: ${slots}`;
  });
  return `Huấn luyện viên phù hợp tại QA-Gym:\n${lines.join("\n")}`;
}

function solveEquipmentQuery({ text, bodyMetrics, allEquipment, normalizeVietnamese }) {
  if (!allEquipment.length) return "Hiện chưa có dữ liệu máy tập đang hoạt động.";

  const muscleMap = [
    { regex: /cardio|chay bo|xe dap|tim mach|dot mo|giam mo|giam can/, keywords: ["cardio", "chay", "xe dap", "tim mach"], group: "CARDIO" },
    { regex: /nguc/, keywords: ["nguc", "chest", "bench"], group: "STRENGTH" },
    { regex: /lung|xo/, keywords: ["lung", "xo", "row", "lat", "back"], group: "STRENGTH" },
    { regex: /chan|mong|dui/, keywords: ["chan", "mong", "dui", "squat", "leg"], group: "STRENGTH" },
    { regex: /vai|tay/, keywords: ["vai", "tay", "bicep", "tricep", "shoulder"], group: "STRENGTH" },
    { regex: /bung|core|eo/, keywords: ["bung", "core", "eo", "abs"], group: "STRENGTH" },
  ];

  const matchedMuscles = muscleMap.filter((m) => m.regex.test(text));
  let filtered = allEquipment;

  if (matchedMuscles.length) {
    const keywords = matchedMuscles.flatMap((m) => m.keywords);
    const groups = new Set(matchedMuscles.map((m) => m.group));
    filtered = allEquipment.filter((eq) => {
      const haystack = normalizeVietnamese(`${eq.TenMay} ${eq.NhomCo} ${eq.MoTa}`);
      return groups.has(eq.NhomMay) || keywords.some((kw) => haystack.includes(kw));
    });
  } else if (bodyMetrics?.goalTag === "Giảm mỡ") {
    filtered = allEquipment.filter((eq) => eq.NhomMay === "CARDIO" || eq.NhomMay === "MULTI");
  }

  // Lọc thêm theo vị trí / tầng nếu khách hỏi cụ thể ("tầng 1", "tầng 2"...)
  const floorMatch = text.match(/tang\s*(\d+)/);
  if (floorMatch) {
    const byFloor = filtered.filter((eq) =>
      normalizeVietnamese(eq.ViTri).includes(`tang ${floorMatch[1]}`)
    );
    if (!byFloor.length) {
      return `Hiện chưa ghi nhận máy tập phù hợp ở tầng ${floorMatch[1]} trong danh sách hoạt động.`;
    }
    filtered = byFloor;
  }

  if (!filtered.length) filtered = allEquipment;

  const lines = filtered
    .slice(0, 8)
    .map((m) => `- ${m.TenMay} (${m.SoLuong} máy · ${m.NhomCo || m.NhomMay}${m.ViTri ? ` · ${m.ViTri}` : ""})`);

  return `Các máy tập phù hợp hiện có tại QA-Gym (${filtered.length} dòng máy):\n${lines.join("\n")}`;
}

function solveProductsQuery({ text, budget, bodyMetrics, products, promos, normalizeVietnamese, formatMoney }) {
  if (!products.length) return "Hiện chưa có sản phẩm phù hợp tại cửa hàng QA-Gym.";

  let filtered = products;
  const searchTerms = [];
  if (/whey|protein|tang co/.test(text) || /tang co/i.test(bodyMetrics?.goalTag || "")) {
    searchTerms.push("whey", "protein", "creatine", "bcaa", "tang co");
  }
  if (/giam mo|giam can|burn/.test(text)) {
    searchTerms.push("fat", "carnitine", "nuoc", "dien giai");
  }
  if (/nuoc|uong|dien giai/.test(text)) {
    searchTerms.push("nuoc", "dien giai", "revive", "pocari", "suoi");
  }
  if (/phu kien|gang|binh|day|do tap/.test(text)) {
    searchTerms.push("gang", "binh", "day", "phu kien");
  }

  if (searchTerms.length) {
    const byTerm = products.filter((p) => {
      const hay = normalizeVietnamese(`${p.TenSanPham} ${p.TenDanhMuc} ${p.MoTa}`);
      return searchTerms.some((t) => hay.includes(t));
    });
    if (byTerm.length) filtered = byTerm;
  }

  if (budget) {
    const byBudget = filtered.filter((p) => {
      const price = Number(p.GiaBan || 0);
      if (budget.max && price > budget.max) return false;
      if (budget.min && price < budget.min) return false;
      return true;
    });
    if (!byBudget.length) {
      const cheapest = [...products].sort((a, b) => Number(a.GiaBan) - Number(b.GiaBan))[0];
      return `Không có sản phẩm phù hợp khớp mức ngân sách đó. Sản phẩm giá thấp nhất hiện tại là ${cheapest.TenSanPham} (${formatMoney(cheapest.GiaBan)}/${cheapest.DonViTinh || "sp"}).`;
    }
    filtered = byBudget;
  }

  if (/dat nhat|mac nhat|cao nhat|re nhat|thap nhat/.test(text)) {
    const sorted = [...filtered].sort((a, b) => Number(a.GiaBan || 0) - Number(b.GiaBan || 0));
    const picked = /dat nhat|mac nhat|cao nhat/.test(text) ? sorted[sorted.length - 1] : sorted[0];
    const kind = /dat nhat|mac nhat|cao nhat/.test(text) ? "cao nhất" : "thấp nhất";
    return `Sản phẩm có giá ${kind} là ${picked.TenSanPham}: ${formatMoney(picked.GiaBan)} / ${picked.DonViTinh || "sản phẩm"}${picked.TenDanhMuc ? ` (${picked.TenDanhMuc})` : ""}.`;
  }

  const lines = filtered
    .slice(0, 6)
    .map((p) => `- ${p.TenSanPham}: ${formatMoney(p.GiaBan)} / ${p.DonViTinh || "sản phẩm"}${p.TenDanhMuc ? ` (${p.TenDanhMuc})` : ""}`);

  if (promos.length && /khuyen mai|ma giam|giam gia|uu dai/.test(text)) {
    const p = promos[0];
    lines.push(
      `- Mã ưu đãi hiện có: ${p.MaKhuyenMai} (${Number(p.PhanTramGiam) > 0 ? `giảm ${p.PhanTramGiam}%` : `giảm ${formatMoney(p.SoTienGiam)}`}${p.DieuKien ? `, ${p.DieuKien}` : ""}).`
    );
  }

  return `Sản phẩm phù hợp tại cửa hàng QA-Gym:\n${lines.join("\n")}`;
}

async function answerQuestion({ message, history, accountId, tools, formatters }) {
  const { formatMoney, normalizeVietnamese } = formatters;
  const text = normalizeVietnamese(message);
  const now = new Date();

  const budget = extractBudgetConstraint(message);
  const durationConstraint = extractDurationConstraint(message);
  const timeFilter = extractTimeConstraint(message, now);

  // Nhận diện các ý định thành phần trong câu hỏi phức tạp
  const wantsComparison =
    /so sanh|khac nhau|khac gi|diem khac|hon gi|kinh te hon|loi hon|tot hon|dang tien hon|giua .* va|hay la|nen chon .* hay/.test(
      text
    );
  const wantsDiscountOrMath =
    /\bap ma\b|sau giam|giam duoc bao nhieu|con bao nhieu tien|tinh tien|moi thang bao nhieu|1 thang bao nhieu|tiet kiem duoc bao nhieu|\bdon (?:hang )?\d|\bmua \d+|het bao nhieu|tong tien/.test(
      text
    );
  const wantsPrivileges =
    /co duoc|co kem|co bao gom|quyen loi|xong hoi|tu do|pt mien phi|phong tam|gui xe|inbody|\bkem\s+(?:\d+\s+buoi\s+)?pt\b|\bho tro pt\b|goi\s+(?:nao|gi).*(?:\bpt\b|xong hoi|tu do|inbody|khan)/.test(
      text
    );

  const wantsMyMembership =
    (!wantsPrivileges || /het han|con han|con bao nhieu ngay|ngay ket thuc|thanh toan/.test(text)) &&
    /(goi tap|goi hien tai|the hoi vien|dang ky|het han|con han|con bao nhieu ngay).*(cua toi|cua minh|toi dang|toi da|minh dang|minh da)|(cua toi|cua minh|toi dang|toi da|minh dang|minh da).*(goi tap|goi hien tai|het han|con han|dang ky|dung goi)/.test(
      text
    );
  const wantsMyCheckins =
    /lich su check in|toi da check in|lan check in|check in may buoi|di tap may buoi|thang nay.*(tap|check in)|lich su ra vao|lich su tap/.test(
      text
    );
  const wantsMyPtBookings =
    /(lich thue pt|lich pt|buoi pt|dat pt).*(cua toi|cua minh|toi da|minh)|(toi da|minh da).*(dat pt|thue pt)/.test(
      text
    );
  const wantsMyOrders = /don hang|don mua|hang toi dat|lich su mua|giao toi dau/.test(text);
  const wantsCrowding =
    /dong khong|it dong|bao nhieu nguoi|mat do|gio cao diem|gio vang|gio it nguoi|luc nao it|may gio.*it|khung gio.*(?:it|dong)|thoang nhat|vang nhat/.test(
      text
    );
  const wantsPromos = /khuyen mai|voucher|giam gia|ma uu dai|uu dai|\bap ma\b/.test(text);
  const mentionsPtAsPackageFeature =
    /(?:goi|co kem|kem|ho tro|bao gom|tang)\s+(?:\d+\s+buoi\s+)?pt\b/.test(text) &&
    !/thue pt|pt nao|lich pt|huan luyen vien|coach|gia thue pt|pt.*ranh|ranh.*\bpt\b/.test(text);
  const wantsTrainers =
    !wantsMyPtBookings &&
    !mentionsPtAsPackageFeature &&
    (/\bpt\b|huan luyen vien|coach|lich trong|co ai day|thue nguoi huong dan/.test(text) ||
      (timeFilter !== null && /ranh|day|tap|buoi|lich/.test(text) && !wantsCrowding));
  const wantsEquipment =
    /may tap|thiet bi|dung cu tap|cardio|ta don|may chay|tap may gi|bai tap|nhom co|nguc|lung|chan|mong|bung|vai|tay/.test(
      text
    );
  const wantsProducts =
    !wantsMyOrders &&
    /san pham|whey|protein|creatine|bcaa|nuoc|binh|gang tay|do tap|cua hang|mua hang|thuc pham bo sung|uong gi|an gi/.test(
      text
    );
  const wantsPackages =
    (!wantsMyMembership || /gia han|nang cap|doi goi|mua moi|chon goi|tu van/.test(text)) &&
    /goi tap|goi nao|goi re|goi dat|goi dai|goi ngan|gia tap|dang ky goi|gia han|nang cap|tu van goi|chon goi|bang gia|ngan sach|goi do|goi nay|goi thu|goi vip|goi khoi dong|^\s*goi\s+\d+\s+thang/.test(
      text
    );
  const wantsExtremumPackage =
    /dat nhat|mac nhat|dat do nhat|cao nhat|gia cao nhat|nhieu tien nhat|vip nhat|xin nhat|cao cap nhat|ngan nhat|it thang nhat|nhieu quyen loi|day du nhat|nhieu dich vu|dai nhat|lau nhat|re nhat|thap nhat|it tien nhat|gia mem nhat|tiet kiem nhat|tang nhieu thang|thang tang cao nhat|moi thang re nhat|chia theo thang re nhat|moi thang dat nhat|moi thang cao nhat|don gia cao nhat/.test(
      text
    );
  const wantsPlanAdvice =
    /lo trinh|lich tap|nen tap|chi so bmi|the trang|can nang|chieu cao|cao \d|nang \d/.test(text);
  const wantsGuide =
    /check in|quet qr|khuon mat|cach vao phong|cach dang ky|thanh toan|huy goi|bao luu|doi goi|gio mo cua/.test(
      text
    );

  // Tải song song dữ liệu cần thiết
  const [profile, packages, memberships, promos, products, trainers, allEquipment] =
    await Promise.all([
      wantsPlanAdvice || wantsPackages || wantsTrainers || wantsEquipment || wantsProducts
        ? tools.getMyProfile(accountId)
        : null,
      wantsComparison ||
      wantsDiscountOrMath ||
      wantsPrivileges ||
      wantsPackages ||
      wantsExtremumPackage ||
      wantsMyMembership
        ? tools.getActivePackages()
        : [],
      wantsMyMembership ||
      wantsPrivileges ||
      (wantsPackages && /gia han|nang cap|hien tai/.test(text))
        ? tools.getMyMembership(accountId)
        : [],
      wantsPromos || wantsDiscountOrMath || wantsPackages || wantsProducts
        ? tools.getActivePromotions()
        : [],
      wantsProducts || wantsDiscountOrMath ? tools.getActiveProducts({}) : [],
      wantsTrainers ? tools.getActiveTrainers({}) : [],
      wantsEquipment || wantsPlanAdvice ? tools.getActiveEquipment({}) : [],
    ]);

  const bodyMetrics = extractBodyMetrics(message, profile, normalizeVietnamese);
  const targetPackages = packages.length
    ? resolvePackagesFromTextOrHistory(text, packages, history, memberships, normalizeVietnamese)
    : [];

  const sections = [];

  // 1. Gói tập cá nhân / gia hạn / check-in / lịch PT / đơn hàng của tôi
  if (wantsMyMembership) {
    if (!memberships.length) {
      sections.push(
        "Tài khoản của bạn hiện chưa có đăng ký gói tập nào tại QA-Gym. Bạn có thể xem và đăng ký ngay ở mục Gói tập trên app."
      );
    } else {
      const latest = memberships[0];
      const remaining =
        latest.SoNgayConLai >= 0
          ? `còn ${latest.SoNgayConLai} ngày`
          : `đã quá hạn ${Math.abs(latest.SoNgayConLai)} ngày`;
      const matchedPkg = packages.find(
        (p) => normalizeVietnamese(p.TenGoi) === normalizeVietnamese(latest.TenGoi)
      );
      const privLine = matchedPkg
        ? `\n- Quyền lợi gói: ${getConcisePrivileges(matchedPkg, 5) || matchedPkg.MoTa}`
        : "";
      sections.push(
        [
          `Gói tập gần nhất của bạn là ${latest.TenGoi} (${latest.TrangThaiDangKyText}):`,
          `- Thời hạn: ${latest.SoThang} tháng${latest.ThangTang ? ` + ${latest.ThangTang} tháng tặng` : ""}`,
          `- Hiệu lực: ${latest.NgayBatDau} đến ${latest.NgayKetThuc} (${remaining})`,
          `- Thanh toán: ${formatMoney(latest.GiaThanhToan)} (${latest.TrangThaiThanhToanText})${privLine}`,
        ].join("\n")
      );
    }
  }

  if (wantsMyCheckins) {
    const checkins = await tools.getMyCheckinHistory(accountId);
    if (!checkins.length) {
      sections.push("Bạn chưa có lượt check-in nào được ghi nhận tại QA-Gym.");
    } else {
      const nowMonth = now.getMonth() + 1;
      const nowYear = now.getFullYear();
      const thisMonthCount = checkins.filter((c) => {
        const m = String(c.ThoiGianCheckIn || "").match(/(\d{2})\/(\d{2})\/(\d{4})/);
        return m && Number(m[2]) === nowMonth && Number(m[3]) === nowYear;
      }).length;
      const lines = checkins
        .slice(0, 5)
        .map((c, i) => `${i + 1}. Vào ${c.ThoiGianCheckIn} (${c.PhuongThuc}) - ${c.TrangThaiText}`);
      sections.push(
        `Trong dữ liệu gần nhất, bạn có ${thisMonthCount} lượt check-in trong tháng ${nowMonth}/${nowYear} (5 lần gần nhất):\n${lines.join("\n")}`
      );
    }
  }

  if (wantsMyPtBookings) {
    const bookings = await tools.getMyPtBookings(accountId);
    if (!bookings.length) {
      sections.push(
        "Bạn chưa có lịch thuê PT nào. Bạn có thể chọn PT và khung giờ trống ở mục PT trên app."
      );
    } else {
      const lines = bookings
        .slice(0, 5)
        .map((b, i) => `${i + 1}. PT ${b.HoTenPT} - ${b.NgayLam} (${b.GioBatDau}-${b.GioKetThuc}): ${b.TrangThaiText}`);
      sections.push(`Lịch thuê PT của bạn:\n${lines.join("\n")}`);
    }
  }

  if (wantsMyOrders) {
    const orders = await tools.getMyOrders(accountId);
    if (!orders.length) {
      sections.push("Bạn chưa có đơn hàng nào tại cửa hàng QA-Gym.");
    } else {
      const lines = orders.slice(0, 5).map((o) => {
        const itemsText = o.SanPham ? ` · Món: ${o.SanPham}` : "";
        const addrText = o.DiaChiGiaoHang ? ` · Giao: ${o.DiaChiGiaoHang}` : "";
        return `- Đơn #${o.DonHangID} (${o.NgayDat}): ${formatMoney(o.TongTien)} · ${o.TrangThaiDonText} · TT: ${o.TrangThaiThanhToanText}${itemsText}${addrText}`;
      });
      sections.push(`Các đơn hàng gần nhất của bạn:\n${lines.join("\n")}`);
    }
  }

  // 2. Kiểm tra ngân sách kết hợp gói tập + sản phẩm ("có 2 triệu mua gói 3 tháng + whey có đủ không?")
  let handledCombinedBudget = false;
  if (
    budget?.max &&
    (wantsPackages || durationConstraint) &&
    wantsProducts &&
    /du khong|co du|du hay thieu|thieu hay du|het tong|tong chi phi|tong cong/.test(text)
  ) {
    const pkgCandidate = targetPackages[0] || packages[0];
    const pkgTier = pkgCandidate
      ? pickDurationForPackage(pkgCandidate, durationConstraint, null)
      : null;
    const qty = extractQuantity(message);
    const matchedProd =
      products.find((p) => text.includes(normalizeVietnamese(p.TenSanPham))) ||
      products.find((p) =>
        normalizeVietnamese(p.TenSanPham)
          .split(" ")
          .some((w) => w.length > 2 && text.includes(w))
      ) ||
      products[0];

    if (pkgCandidate && pkgTier && matchedProd) {
      const prodCost = Number(matchedProd.GiaBan || 0) * qty;
      let totalCost = Number(pkgTier.GiaBan || 0) + prodCost;
      let promoNote = "";
      if (wantsPromos && promos[0]) {
        const calc = calculatePromoDiscount(totalCost, pkgTier.SoThang, promos[0]);
        if (calc.eligible) {
          totalCost = calc.finalPrice;
          promoNote = ` (đã trừ mã ${promos[0].MaKhuyenMai} -${formatMoney(calc.discount)})`;
        }
      }
      const diff = budget.max - totalCost;
      const verdict =
        diff >= 0
          ? `ĐỦ ngân sách (còn dư ${formatMoney(diff)}).`
          : `CHƯA ĐỦ ngân sách (còn thiếu ${formatMoney(Math.abs(diff))}).`;
      sections.push(
        [
          `Dự toán cho ${pkgCandidate.TenGoi} (${pkgTier.SoThang} tháng: ${formatMoney(pkgTier.GiaBan)}) + ${qty} x ${matchedProd.TenSanPham} (${formatMoney(prodCost)}):`,
          `- Tổng chi phí: ${formatMoney(totalCost)}${promoNote} so với ngân sách ${formatMoney(budget.max)} -> ${verdict}`,
        ].join("\n")
      );
      handledCombinedBudget = true;
    }
  }

  // 3. Xử lý câu hỏi So sánh gói / Cực trị gói / Quyền lợi / Tính tiền giảm giá
  let handledPackageDeepDive = handledCombinedBudget;
  if (!handledPackageDeepDive && wantsComparison && (wantsPackages || targetPackages.length >= 1)) {
    sections.push(
      solvePackageComparison({
        targetPackages,
        allPackages: packages,
        durationConstraint,
        budget,
        promos,
        formatMoney,
      })
    );
    handledPackageDeepDive = true;
  }

  if (!handledPackageDeepDive && wantsExtremumPackage && !/khuyen mai|tinh tien|\bap ma\b/.test(text)) {
    sections.push(solvePackageExtremum(packages, text, budget, durationConstraint, formatMoney));
    handledPackageDeepDive = true;
  }

  if (!handledPackageDeepDive && wantsPrivileges) {
    const privAnswer = solvePrivilegeQuery({
      text,
      targetPackages,
      allPackages: packages,
      memberships,
      budget,
      durationConstraint,
      normalizeVietnamese,
      formatMoney,
    });
    if (privAnswer) {
      sections.push(privAnswer);
      handledPackageDeepDive = true;
    }
  }

  if (!handledPackageDeepDive && wantsDiscountOrMath) {
    const mathAnswer = solveDiscountOrPriceCalculation({
      text,
      rawMessage: message,
      targetPackages,
      allPackages: packages,
      durationConstraint,
      promos,
      products,
      history,
      normalizeVietnamese,
      formatMoney,
    });
    if (mathAnswer) {
      sections.push(mathAnswer);
      handledPackageDeepDive = true;
    }
  }

  // 4. Tư vấn thể trạng BMI / Lộ trình tập
  if (wantsPlanAdvice && bodyMetrics.hasBodyData && !wantsPackages) {
    const parts = [];
    if (bodyMetrics.bmi) {
      parts.push(
        `Chỉ số BMI ước tính của bạn là ${bodyMetrics.bmi} (${bodyMetrics.heightCm}cm, ${bodyMetrics.weightKg}kg) -> ${bodyMetrics.bmiLabel}.`
      );
    }
    if (bodyMetrics.goalTag) {
      parts.push(`Với mục tiêu "${bodyMetrics.goalTag}", bạn nên duy trì 3-5 buổi/tuần, kết hợp tập kháng lực và cardio.`);
    }
    if (!wantsEquipment && !wantsTrainers && allEquipment.length) {
      const sampleEq = allEquipment.slice(0, 4).map((e) => e.TenMay).join(", ");
      parts.push(`- Máy tập gợi ý tại QA-Gym: ${sampleEq}.`);
    }
    if (parts.length) sections.push(parts.join("\n"));
  }

  // 5. Gói tập (nếu chưa trả lời qua nhánh so sánh/cực trị/quyền lợi/tính giá ở trên)
  if (!handledPackageDeepDive && wantsExtremumPackage) {
    sections.push(solvePackageExtremum(packages, text, budget, durationConstraint, formatMoney));
  } else if (!handledPackageDeepDive && wantsPackages) {
    if (targetPackages.length && !budget && !durationConstraint && !/gia han|nang cap|tu van|goi nao/.test(text)) {
      const lines = targetPackages.map((p) => {
        const priv = getConcisePrivileges(p, 5) ? `\n  Quyền lợi: ${getConcisePrivileges(p, 5)}` : "";
        return `- ${p.TenGoi}: ${summarizePackageDurations(p, formatMoney)}${priv}`;
      });
      sections.push(`Thông tin chi tiết gói bạn hỏi:\n${lines.join("\n")}`);
    } else {
      sections.push(
        solvePackagesRecommendation({
          text,
          budget,
          durationConstraint,
          bodyMetrics,
          promos,
          packages,
          wantsPromos,
          normalizeVietnamese,
          formatMoney,
        })
      );
    }
  }

  // 5. Huấn luyện viên PT & lịch trống theo khung giờ / ngân sách / chuyên môn
  if (wantsTrainers) {
    sections.push(
      solveTrainersQuery({
        text,
        budget,
        timeFilter,
        bodyMetrics,
        trainers,
        history,
        normalizeVietnamese,
        formatMoney,
      })
    );
  }

  // 6. Mật độ phòng tập & giờ nên đi
  if (wantsCrowding) {
    const crowding = await tools.getGymCrowding();
    sections.push(
      [
        `Hiện tại phòng tập đang ghi nhận ${crowding.currentCount} hội viên đang tập.`,
        crowding.peakHours.length ? `- Giờ thường đông nhất: ${crowding.peakHours.join(", ")}` : "",
        crowding.quietHours.length ? `- Khung giờ thoáng / ít đông hơn: ${crowding.quietHours.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join("\n")
    );
  }

  // 7. Máy tập theo nhóm cơ / mục tiêu
  if (wantsEquipment) {
    sections.push(
      solveEquipmentQuery({
        text,
        bodyMetrics,
        allEquipment,
        normalizeVietnamese,
      })
    );
  }

  // 8. Sản phẩm cửa hàng theo ngân sách / mục tiêu
  if (wantsProducts && !handledCombinedBudget && !(wantsDiscountOrMath && handledPackageDeepDive)) {
    sections.push(
      solveProductsQuery({
        text,
        budget,
        bodyMetrics,
        products,
        promos,
        normalizeVietnamese,
        formatMoney,
      })
    );
  }

  // 9. Mã khuyến mãi (nếu khách hỏi riêng hoặc đi kèm mà chưa tính giá cụ thể ở trên)
  if (wantsPromos && !wantsDiscountOrMath && !handledCombinedBudget) {
    if (!promos.length) {
      sections.push("Hiện tại chưa có mã khuyến mãi nào đang mở áp dụng.");
    } else {
      const lines = promos.map((p) => {
        const value =
          Number(p.PhanTramGiam) > 0
            ? `giảm ${p.PhanTramGiam}%`
            : `giảm ${formatMoney(p.SoTienGiam)}`;
        return `- Mã ${p.MaKhuyenMai} (${p.TenKhuyenMai}): ${value}, HSD đến ${p.NgayKetThuc}${p.DieuKien ? ` · ĐK: ${p.DieuKien}` : ""}`;
      });
      sections.push(`Mã khuyến mãi đang áp dụng tại QA-Gym:\n${lines.join("\n")}`);
    }
  }

  if (sections.length) {
    return sections.join("\n\n");
  }

  // 10. Hướng dẫn chính sách & thao tác app
  if (wantsGuide) {
    return [
      "Hướng dẫn chính sách & thao tác trên QA-Gym:",
      "- Check-in phòng tập: Mở tab Check-in QR để quét mã 1 lần tại quầy, hoặc dùng check-in khuôn mặt nếu tài khoản đã cập nhật ảnh đại diện rõ mặt.",
      "- Đăng ký / gia hạn / nâng cấp gói: Vào mục Gói tập chọn gói và thời hạn mới; nếu cần hỗ trợ bảo lưu, đổi gói hoặc hủy giao dịch đặc biệt, bạn liên hệ trực tiếp quầy lễ tân QA-Gym.",
      "- Thuê PT & mua sản phẩm: Chọn PT + ca trống ở tab PT hoặc đặt sản phẩm ở tab Cửa hàng (hỗ trợ tiền mặt tại quầy và chuyển khoản).",
    ].join("\n");
  }

  // 11. Chào hỏi
  if (/^(xin )?chao|hello|hi\b|ban la ai|lam duoc gi|ho tro gi/.test(text)) {
    return [
      "Xin chào! Tôi là QA-Gym AI. Bạn có thể hỏi các câu chi tiết như:",
      "- Tư vấn gói tập theo ngân sách/thời hạn, so sánh 2 gói hoặc tính giá sau khi áp mã khuyến mãi",
      "- Tìm PT theo chuyên môn, mức giá hoặc khung giờ trống cụ thể (buổi tối, cuối tuần, ngày mai...)",
      "- Hỏi quyền lợi gói hiện tại của bạn, lịch sử check-in, mật độ phòng gym, máy tập theo nhóm cơ hoặc đơn hàng",
    ].join("\n");
  }

  return "Tôi chỉ hỗ trợ các thông tin liên quan đến phòng tập QA-Gym (gói tập, hội viên, PT, máy tập, check-in, sản phẩm, đơn hàng và khuyến mãi). Bạn có thể nêu rõ ngân sách, thời gian, mục tiêu hoặc tên gói/PT để tôi trả lời sát nhất nhé!";
}

module.exports = {
  answerQuestion,
  extractBudgetConstraint,
  extractDurationConstraint,
  extractTimeConstraint,
  calculatePromoDiscount,
};
