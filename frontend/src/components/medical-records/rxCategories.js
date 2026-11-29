/**
 * Loại bệnh used to group prescription templates (đơn thuốc mẫu).
 * The doctor may also type a group that is not in this list.
 */
export const RX_CATEGORIES = [
  'Hô hấp',
  'Tai – Mũi – Họng',
  'Tiêu hóa',
  'Tim mạch – Huyết áp',
  'Nội tiết – Đái tháo đường',
  'Cơ xương khớp',
  'Thần kinh',
  'Da liễu',
  'Mắt',
  'Tiết niệu – Thận',
  'Sản – Phụ khoa',
  'Nhi khoa',
  'Răng hàm mặt',
  'Dị ứng – Miễn dịch',
  'Khác'
];

// [group, words found in the diagnosis / template name]
const HINTS = [
  ['Tai – Mũi – Họng', ['họng', 'amidan', 'amiđan', 'xoang', 'viêm tai', 'mũi', 'thanh quản']],
  ['Hô hấp', ['phế quản', 'phổi', 'hen', 'ho ', 'ho,', 'cảm cúm', 'cúm', 'cảm lạnh', 'hô hấp']],
  ['Tiêu hóa', ['dạ dày', 'tá tràng', 'tiêu chảy', 'đau bụng', 'táo bón', 'tiêu hóa', 'tiêu hoá', 'đại tràng', 'trào ngược', 'gan']],
  ['Tim mạch – Huyết áp', ['huyết áp', 'tim', 'mạch vành', 'rối loạn nhịp', 'mỡ máu']],
  ['Nội tiết – Đái tháo đường', ['đái tháo đường', 'tiểu đường', 'tuyến giáp', 'nội tiết']],
  ['Cơ xương khớp', ['khớp', 'gout', 'gút', 'thoái hóa', 'thoái hoá', 'cột sống', 'đau lưng', 'xương']],
  ['Thần kinh', ['đau đầu', 'mất ngủ', 'thần kinh', 'chóng mặt', 'đau nửa đầu']],
  ['Da liễu', ['da', 'mụn', 'chàm', 'nấm', 'mề đay', 'vảy nến']],
  ['Mắt', ['mắt', 'kết mạc', 'giác mạc']],
  ['Tiết niệu – Thận', ['tiết niệu', 'thận', 'bàng quang', 'sỏi']],
  ['Sản – Phụ khoa', ['phụ khoa', 'âm đạo', 'thai', 'kinh nguyệt']],
  ['Răng hàm mặt', ['răng', 'nướu', 'lợi']],
  ['Dị ứng – Miễn dịch', ['dị ứng', 'miễn dịch']]
];

/** Best guess of the group for a diagnosis, '' when nothing matches */
export const guessCategory = (text) => {
  const t = ` ${String(text || '').toLowerCase()} `;
  if (!t.trim()) return '';
  const hit = HINTS.find(([, words]) => words.some((w) => t.includes(w)));
  return hit ? hit[0] : '';
};

/** Templates grouped by category, groups in RX_CATEGORIES order then custom ones, "Khác" last */
export const groupByCategory = (templates) => {
  const map = new Map();
  templates.forEach((t) => {
    const key = t.category || 'Khác';
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(t);
  });
  const rank = (k) => (k === 'Khác' ? 999 : (RX_CATEGORIES.indexOf(k) + 1 || 500));
  return [...map.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], 'vi'));
};
