/* =====================================================================
   GIAO DIỆN WEB APP BHXH (chạy trên trình duyệt)
   ===================================================================== */
import { getAuthHeaders, notifySessionExpired } from './auth';

const S = {
  user: null, info: {}, kys: [], khoan: [], mapl: [], phongBan: [], lists: {}, today: '',
  view: 'tongquan', nvKy: null, nvData: null, ttKy: null, ttData: null,
  rpTab: 'chitiet', rpKy: null, rpTuKy: null, rpDenKy: null, rpData: null, setTab: 'info', pq: [], impTab: 'paste', zf: {},
  dashTuKy: null, dashDenKy: null, dashPB: '', dashData: null,
  cache: {} // bộ nhớ đệm hiển thị tức thì khi chuyển tab (xem swrFetch)
};
const $ = (id) => document.getElementById(id);
const V = () => $('view');

// ---------- Tiện ích ----------
function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function fmt(n) { return (Math.round(Number(n) || 0)).toLocaleString('vi-VN'); }
function fmtPct(n) { return (Number(n) || 0).toLocaleString('vi-VN', { maximumFractionDigits: 4 }); }
function fmtD(iso) { return iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : ''; }
function fmtM(k) { return k ? k.slice(5, 7) + '/' + k.slice(0, 4) : ''; }
// Lọc nhanh theo giá trị 0 của 1 cột tùy chọn, dùng ở các bảng theo NV/phòng ban
function zfBar(tab, cols) {
  const cur = S.zf[tab] || {};
  return `<div class="row no-print" style="margin:8px 0">
    <span class="small muted">Lọc theo cột:</span>
    <select onchange="S.zf['${tab}']=Object.assign({},S.zf['${tab}'],{col:this.value});rpRefilter()">
      <option value="">-- chọn cột --</option>
      ${cols.map((c) => `<option value="${c.key}" ${cur.col === c.key ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
    </select>
    <select onchange="S.zf['${tab}']=Object.assign({},S.zf['${tab}'],{mode:this.value});rpRefilter()">
      <option value="">Không lọc</option>
      <option value="zero" ${cur.mode === 'zero' ? 'selected' : ''}>Chỉ hiện dòng có giá trị 0</option>
      <option value="nonzero" ${cur.mode === 'nonzero' ? 'selected' : ''}>Ẩn dòng có giá trị 0</option>
    </select></div>`;
}
function zfApply(tab, rows, cols) {
  const cur = S.zf[tab] || {};
  if (!cur.mode || !cur.col) return rows;
  const c = cols.find((x) => x.key === cur.col);
  if (!c) return rows;
  return rows.filter((r) => cur.mode === 'zero' ? Number(c.get(r)) === 0 : Number(c.get(r)) !== 0);
}
// Sắp xếp danh sách NV trong 1 phòng ban: theo thứ tự Mã phân loại (CT đứng đầu, theo đúng thứ tự
// cấu hình ở Thiết lập → Mã phân loại), NV đã nghỉ việc (đã dừng đóng) luôn xếp cuối cùng.
function plOrderIndex_(maPL) {
  const codes = (S.mapl || []).map((m) => m.ma);
  if (maPL === 'CT') return -1;
  const i = codes.indexOf(maPL);
  return i < 0 ? codes.length : i;
}
function nvResigned_(r, ky) {
  return !!(r.thangDung && (!ky || r.thangDung <= ky));
}
function rpSortCmp_(ky) {
  return (a, b) => {
    const ra = nvResigned_(a, ky) ? 1 : 0, rb = nvResigned_(b, ky) ? 1 : 0;
    if (ra !== rb) return ra - rb;
    const pa = plOrderIndex_(a.maPL), pb = plOrderIndex_(b.maPL);
    if (pa !== pb) return pa - pb;
    return String(a.maNV).localeCompare(String(b.maNV), 'vi');
  };
}
// ---------- Biểu đồ SVG đơn giản (không cần thư viện ngoài) ----------
const CHART_COLORS = ['var(--pri-2)', 'var(--ok)', 'var(--warn)', 'var(--bad)', '#1750B5', '#725139', '#009082', '#C49C57', '#0369a1', '#9A0036'];
function chartBar(data, opts) {
  opts = opts || {};
  const w = opts.width || 560, h = opts.height || 220, pad = 40, top = 22, bottom = 34;
  const max = Math.max(1, ...data.map((d) => d.value));
  const n = Math.max(1, data.length);
  const bw = (w - pad * 2) / n;
  const bars = data.map((d, i) => {
    const bh = Math.round((h - top - bottom) * (d.value / max));
    const bwv = bw * 0.62;
    const x = pad + i * bw + (bw - bwv) / 2;
    const y = h - bottom - bh;
    return `<rect x="${x.toFixed(1)}" y="${y}" width="${bwv.toFixed(1)}" height="${Math.max(bh, 0)}" fill="${opts.color || CHART_COLORS[0]}" rx="3"></rect>
      <text x="${(x + bwv / 2).toFixed(1)}" y="${y - 6}" text-anchor="middle" font-size="12" fill="var(--ink)">${fmt(d.value)}</text>
      <text x="${(x + bwv / 2).toFixed(1)}" y="${h - bottom + 16}" text-anchor="middle" font-size="11" fill="var(--muted)">${esc(d.label)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:${h}px" role="img">
    <line x1="${pad}" y1="${h - bottom}" x2="${w - pad}" y2="${h - bottom}" stroke="var(--line)"></line>${bars}</svg>`;
}
function chartLine(labels, series, opts) {
  opts = opts || {};
  const w = opts.width || 700, h = opts.height || 240, padL = 46, padR = 14, top = 18, bottom = 30;
  const allVals = series.reduce((a, s) => a.concat(s.values), []);
  const max = Math.max(1, ...allVals);
  const n = labels.length;
  const x = (i) => padL + (n <= 1 ? (w - padL - padR) / 2 : (w - padL - padR) * i / (n - 1));
  const y = (v) => top + (h - top - bottom) * (1 - v / max);
  const grid = [0, 0.5, 1].map((f) => {
    const yy = top + (h - top - bottom) * (1 - f);
    return `<line x1="${padL}" y1="${yy.toFixed(1)}" x2="${w - padR}" y2="${yy.toFixed(1)}" stroke="var(--line)"></line>
      <text x="${padL - 6}" y="${(yy + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--muted)">${fmt(Math.round(max * f))}</text>`;
  }).join('');
  const lines = series.map((s) => {
    const pts = s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const dots = s.values.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3" fill="${s.color}"></circle>`).join('');
    return `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="${s.bold ? 3 : 2}"></polyline>${dots}`;
  }).join('');
  const xlabels = labels.map((m, i) => `<text x="${x(i).toFixed(1)}" y="${h - bottom + 16}" text-anchor="middle" font-size="10" fill="var(--muted)">${esc(m)}</text>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:${h}px" role="img">${grid}${lines}${xlabels}</svg>`;
}
function chartLegend(series) {
  return `<div class="row small" style="gap:14px;margin-top:6px">${series.map((s) => `<span><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${s.color};margin-right:4px"></span>${esc(s.label)}</span>`).join('')}</div>`;
}
// Biểu đồ cột chồng theo tháng, mỗi tháng 1 cột chia đoạn theo từng nhóm (ví dụ phòng ban), có tổng in đậm phía trên
// Biểu đồ cột nhóm theo tháng (ví dụ Tăng mới / Nghỉ việc), mỗi tháng vài cột đặt cạnh nhau, có nhãn số trên mỗi cột
function chartGroupedBar(labels, series, opts) {
  opts = opts || {};
  const w = opts.width || 700, h = opts.height || 260, padL = 40, padR = 14, top = 24, bottom = 34;
  const n = Math.max(1, labels.length);
  const allVals = series.reduce((a, s) => a.concat(s.values.map((v) => Math.abs(v || 0))), []);
  const max = Math.max(1, ...allVals);
  const groupW = (w - padL - padR) / n;
  const barW = (groupW * 0.7) / series.length;
  const zeroY = h - bottom;
  const bars = labels.map((lab, i) => {
    const gx = padL + i * groupW + groupW * 0.15;
    let segs = '';
    series.forEach((ser, si) => {
      const v = ser.values[i] || 0;
      const bh = (h - top - bottom) * (Math.abs(v) / max);
      const x = gx + si * barW;
      const y = zeroY - bh;
      segs += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(barW * 0.82).toFixed(1)}" height="${bh.toFixed(1)}" fill="${ser.color}" rx="2"></rect>
        <text x="${(x + barW * 0.41).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="10" fill="var(--ink)">${fmt(v)}</text>`;
    });
    return `${segs}<text x="${(gx + groupW * 0.35).toFixed(1)}" y="${h - bottom + 16}" text-anchor="middle" font-size="10" fill="var(--muted)">${esc(lab)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:${h}px" role="img">
    <line x1="${padL}" y1="${zeroY}" x2="${w - padR}" y2="${zeroY}" stroke="var(--line)"></line>${bars}</svg>`;
}
// ---------- Biểu đồ cho trang Tổng quan dạng "Executive Summary" ----------
// Màu đã kiểm tra bằng bộ kiểm tra bảng màu (phân biệt được với người mù màu); số liệu luôn có nhãn đi kèm.
const EX_NAM = '#9A0036', EX_NU = '#C49C57', EX_KHAC = '#8a94a3';
const EX_PALETTE = ['#9A0036', '#009082', '#1750B5', '#725139', '#C49C57'];
const shortLabel = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
// Gộp các nhóm sau nhóm thứ `max` thành "Khác" để biểu đồ không bị chật
function foldTop(list, max, keys) {
  if (list.length <= max) return list;
  const top = list.slice(0, max - 1), rest = list.slice(max - 1);
  const khac = { phongBan: 'Khác (' + rest.length + ' phòng ban)' };
  keys.forEach((k) => { khac[k] = rest.reduce((s, r) => s + (r[k] || 0), 0); });
  return top.concat([khac]);
}
// Cột chồng theo phòng ban: mỗi cột chia đoạn Nữ / Nam (/ Chưa rõ), tổng ở đỉnh cột
function chartStackPB(list) {
  const data = foldTop(list, 7, ['tong', 'nu', 'nam', 'khac']);
  const w = 360, h = 270, padL = 34, padR = 4, top = 22, bottom = 62;
  const n = Math.max(1, data.length), slot = (w - padL - padR) / n, bw = Math.min(46, slot * 0.6);
  const max = Math.max(1, ...data.map((d) => d.tong));
  const H = h - top - bottom;
  let body = '';
  data.forEach((d, i) => {
    const x = padL + i * slot + (slot - bw) / 2;
    let y = h - bottom;
    [['nu', EX_NU, 'Nữ'], ['nam', EX_NAM, 'Nam'], ['khac', EX_KHAC, 'Chưa rõ']].forEach(([k, c, lab]) => {
      const v = d[k] || 0; if (!v) return;
      const sh = H * v / max;
      y -= sh;
      body += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(sh - 2, 1).toFixed(1)}" fill="${c}" rx="2"><title>${esc(d.phongBan)} – ${lab}: ${fmt(v)}</title></rect>`;
      if (sh >= 16) body += `<text x="${(x + bw / 2).toFixed(1)}" y="${(y + sh / 2 + 4).toFixed(1)}" text-anchor="middle" font-size="11" fill="#fff">${fmt(v)}</text>`;
    });
    body += `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-size="11" fill="var(--muted)">${fmt(d.tong)}</text>
      <text transform="translate(${(x + bw / 2 + 4).toFixed(1)},${h - bottom + 10}) rotate(-35)" text-anchor="end" font-size="10.5" fill="var(--ink)"><title>${esc(d.phongBan)}</title>${esc(shortLabel(d.phongBan, 14))}</text>`;
  });
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto" role="img">
    <line x1="${padL}" y1="${h - bottom}" x2="${w - padR}" y2="${h - bottom}" stroke="var(--line)"></line>${body}</svg>`;
}
// Thanh ngang theo phòng ban (giống "Hires by Business Unit")
function chartHBarPB(list, color, opts) {
  const data = foldTop(list, 9, ['tong']);
  if (!data.length) return '<div class="muted small" style="padding:30px 0;text-align:center">Không có dữ liệu trong khoảng đã chọn.</div>';
  const w = (opts && opts.width) || 360, rowH = (opts && opts.rowH) || 24, labW = 128, padR = 34, h = data.length * rowH + 8;
  const max = Math.max(1, ...data.map((d) => d.tong));
  const body = data.map((d, i) => {
    const y = 4 + i * rowH + (rowH - 24) / 2, bw = (w - labW - padR) * d.tong / max;
    return `<text x="${labW - 8}" y="${y + 15}" text-anchor="end" font-size="11" fill="var(--ink)"><title>${esc(d.phongBan)}</title>${esc(shortLabel(d.phongBan, 20))}</text>
      <rect x="${labW}" y="${y + 3}" width="${Math.max(bw, 2).toFixed(1)}" height="16" fill="${color}" rx="2"><title>${esc(d.phongBan)}: ${fmt(d.tong)}</title></rect>
      <text x="${(labW + bw + 6).toFixed(1)}" y="${y + 15}" font-size="11" fill="var(--muted)">${fmt(d.tong)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto" role="img">${body}</svg>`;
}
// Vùng (area) theo tháng cho 2 chuỗi, chuỗi lớn vẽ trước (phía sau)
function chartAreaMonths(labels, series, opts) {
  opts = opts || {};
  const w = opts.width || 360, h = opts.height || 250, padL = 8, padR = 8, top = 22, bottom = 30;
  const n = labels.length;
  const max = Math.max(1, ...series.reduce((a, s) => a.concat(s.values), []));
  const x = (i) => padL + 14 + (n <= 1 ? (w - padL - padR - 28) / 2 : (w - padL - padR - 28) * i / (n - 1));
  const y = (v) => top + (h - top - bottom) * (1 - v / max);
  const base = h - bottom;
  const order = series.slice().sort((a, b) => b.values.reduce((s, v) => s + v, 0) - a.values.reduce((s, v) => s + v, 0));
  const fmtShort = (v) => (v >= 1e9 ? (v / 1e9).toFixed(1) + ' tỷ' : v >= 1e6 ? Math.round(v / 1e6) + ' tr' : fmt(v));
  let body = '';
  order.forEach((s) => {
    const pts = s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
    body += `<polygon points="${x(0).toFixed(1)},${base} ${pts.join(' ')} ${x(n - 1).toFixed(1)},${base}" fill="${s.color}" fill-opacity="0.28"></polygon>
      <polyline points="${pts.join(' ')}" fill="none" stroke="${s.color}" stroke-width="2"></polyline>`;
    s.values.forEach((v, i) => {
      body += `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="4" fill="${s.color}" stroke="var(--card)" stroke-width="2"><title>${esc(labels[i])} – ${esc(s.label)}: ${fmt(v)}</title></circle>`;
      if (n <= (opts.maxLabels || 8)) body += `<text x="${x(i).toFixed(1)}" y="${(y(v) - 9).toFixed(1)}" text-anchor="middle" font-size="10" fill="var(--muted)">${fmtShort(v)}</text>`;
    });
  });
  const step = Math.ceil(n / (opts.maxLabels || 8));
  const xl = labels.map((m, i) => (i % step ? '' : `<text x="${x(i).toFixed(1)}" y="${base + 16}" text-anchor="middle" font-size="10" fill="var(--muted)">${esc(m)}</text>`)).join('');
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto" role="img">
    <line x1="${padL}" y1="${base}" x2="${w - padR}" y2="${base}" stroke="var(--line)"></line>${body}${xl}</svg>`;
}
// Bánh vòng (donut) theo phòng ban, có nhãn số ở từng phần
// Biểu đồ tròn khuyết tâm, các lát bo góc mềm và tách nhẹ. Lát đủ lớn ghi % và số NV ngay trên lát;
// lát nhỏ (không đủ chỗ ghi) được liệt kê ở mục "Tỷ lệ nhỏ" bên dưới.
function chartDonutPB(list) {
  const data = foldTop(list, 5, ['tong']).filter((d) => d.tong > 0);
  const total = data.reduce((s, d) => s + d.tong, 0);
  if (!total) return '<div class="muted small" style="padding:30px 0;text-align:center">Không có dữ liệu trong khoảng đã chọn.</div>';
  const S = 240, c = S / 2, R = 108, r = 36, SW = 8, GAP = 3, SMALL = 0.08;
  const pctTxt = (v) => { const x = (v / total) * 100; return x > 0 && x < 1 ? '<1%' : Math.round(x) + '%'; };
  const pt = (rad, ang) => `${(c + rad * Math.cos(ang)).toFixed(2)},${(c + rad * Math.sin(ang)).toFixed(2)}`;
  // Thu hình vào nửa nét viền để nét viền bo tròn (stroke-linejoin) không lấn khe hở giữa các lát
  const Ro = R - SW / 2, Ri = r + SW / 2, half = (GAP + SW) / 2;
  const span = (a0, a1, rad) => {
    const pad = half / rad, m = (a0 + a1) / 2;
    return a1 - a0 > 2 * pad ? [a0 + pad, a1 - pad] : [m, m];
  };
  let a = -Math.PI / 2, body = '', labels = '';
  const color = (d, i) => (d.phongBan.startsWith('Khác (') ? EX_KHAC : EX_PALETTE[i % EX_PALETTE.length]);
  data.forEach((d, i) => {
    d._color = color(d, i);
    d._pct = pctTxt(d.tong);
    const frac = d.tong / total, a1 = a + frac * Math.PI * 2, tip = `<title>${esc(d.phongBan)}: ${fmt(d.tong)} NV (${d._pct})</title>`;
    if (data.length === 1) {
      body += `<path d="M${pt(R, 0)} A${R},${R} 0 1 1 ${pt(R, Math.PI)} A${R},${R} 0 1 1 ${pt(R, 0)} M${pt(r, 0)} A${r},${r} 0 1 0 ${pt(r, Math.PI)} A${r},${r} 0 1 0 ${pt(r, 0)}Z" fill="${d._color}" fill-rule="evenodd">${tip}</path>`;
    } else {
      const [o0, o1] = span(a, a1, Ro), [i0, i1] = span(a, a1, Ri);
      const lo = o1 - o0 > Math.PI ? 1 : 0, li = i1 - i0 > Math.PI ? 1 : 0;
      body += `<path d="M${pt(Ro, o0)} A${Ro},${Ro} 0 ${lo} 1 ${pt(Ro, o1)} L${pt(Ri, i1)} A${Ri},${Ri} 0 ${li} 0 ${pt(Ri, i0)}Z" fill="${d._color}" stroke="${d._color}" stroke-width="${SW}" stroke-linejoin="round">${tip}</path>`;
    }
    d._small = frac < SMALL;
    if (!d._small) {
      const m = data.length === 1 ? -Math.PI / 2 : (a + a1) / 2, rm = (R + r) / 2 + 4;
      const x = (c + rm * Math.cos(m)).toFixed(1), y = c + rm * Math.sin(m);
      const big = frac >= 0.1;
      labels += `<text x="${x}" y="${(y + (big ? -1 : 5)).toFixed(1)}" text-anchor="middle" class="pie-lbl" font-size="${big ? 17 : 14}">${d._pct}</text>`;
      if (big) labels += `<text x="${x}" y="${(y + 15).toFixed(1)}" text-anchor="middle" class="pie-lbl pie-lbl-n" font-size="11">${fmt(d.tong)} NV</text>`;
    }
    a = a1;
  });
  const small = data.filter((d) => d._small);
  const legend = `<div class="row small" style="gap:6px 12px;justify-content:center;margin-top:6px">${data.map((d) => `<span title="${esc(d.phongBan)}: ${fmt(d.tong)} NV (${d._pct})"><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${d._color};margin-right:4px"></span>${esc(shortLabel(d.phongBan, 18))} <b>${fmt(d.tong)}</b></span>`).join('')}</div>`;
  const smallBox = small.length ? `<details class="pie-small" open><summary>Tỷ lệ nhỏ</summary><div class="pie-small-list">${small.map((d) => `<div class="pie-small-row" title="${esc(d.phongBan)}"><i style="background:${d._color}"></i><span>${esc(d.phongBan)}</span><em>${fmt(d.tong)} NV</em><b>${d._pct}</b></div>`).join('')}</div></details>` : '';
  return `<svg viewBox="0 0 ${S} ${S}" class="pie-svg" role="img">${body}${labels}</svg>${legend}${smallBox}`;
}
// Biểu tượng nhỏ cho các thẻ (vẽ bằng SVG, không cần ảnh ngoài)
function exPerson(color, x, s) {
  return `<g transform="translate(${x},0) scale(${s})"><circle cx="10" cy="7" r="5.5" fill="${color}"/><path d="M1 30c0-7 4-12 9-12s9 5 9 12z" fill="${color}"/></g>`;
}
function exIcon(kind) {
  if (kind === 'nhansu') {
    let g = '';
    for (let i = 0; i < 9; i++) g += exPerson(i === 6 ? '#C49C57' : (i % 2 ? EX_NU : EX_NAM), i * 19, 0.9);
    return `<svg viewBox="0 0 172 30" width="172" height="34" aria-hidden="true">${g}</svg>`;
  }
  if (kind === 'tangmoi') {
    return `<svg viewBox="0 0 64 34" width="64" height="38" aria-hidden="true">${exPerson(EX_NAM, 10, 1.05)}
      <circle cx="46" cy="12" r="10" fill="#C49C57"/><path d="M46 7v10M41 12h10" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>`;
  }
  if (kind === 'chiphi') {
    return `<svg viewBox="0 0 70 34" width="70" height="38" aria-hidden="true">
      <rect x="4" y="9" width="40" height="22" rx="4" fill="${EX_NU}"/><circle cx="24" cy="20" r="6" fill="#fff" opacity=".9"/>
      <circle cx="54" cy="12" r="9" fill="#C49C57"/><circle cx="54" cy="24" r="9" fill="#725139"/><text x="54" y="16" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">₫</text></svg>`;
  }
  const head = (c, x) => `${exPerson(c, x, 1)}<circle cx="${x + 17}" cy="24" r="5" fill="#fff"/><path d="M${x + 15} 22l4 4M${x + 19} 22l-4 4" stroke="${c}" stroke-width="1.6" stroke-linecap="round"/>`;
  return `<svg viewBox="0 0 100 34" width="100" height="38" aria-hidden="true">${head('#725139', 2)}${head(EX_NAM, 36)}${head('#C49C57', 70)}</svg>`;
}
// Ô nhập số tiền: hiển thị có phân tách hàng ngàn, gõ tới đâu định dạng lại tới đó
function moneyVal(v) { const n = Number(v) || 0; return n ? fmt(n) : ''; }
function onMoneyInput(el) {
  const pos = el.selectionStart, before = el.value.length;
  const digits = el.value.replace(/[^\d]/g, '');
  el.value = digits ? fmt(Number(digits)) : '';
  const diff = el.value.length - before;
  try { el.setSelectionRange(Math.max(0, pos + diff), Math.max(0, pos + diff)); } catch (e) { /* bỏ qua trên input type khác */ }
}
function moneyNum(el) { return Number(String(el.value || '').replace(/[^\d]/g, '')) || 0; }
function nextMonth(k) {
  let y = +k.slice(0, 4), m = +k.slice(5, 7) + 1;
  if (m > 12) { m = 1; y++; }
  return y + '-' + String(m).padStart(2, '0');
}
function opt(list, sel, blank) {
  let h = blank !== undefined ? `<option value="">${esc(blank)}</option>` : '';
  const arr = list.slice();
  if (sel && arr.indexOf(sel) < 0) arr.push(sel);
  arr.forEach((v) => { h += `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(v)}</option>`; });
  return h;
}
function kyOpts(sel, withMaster) {
  let h = withMaster ? `<option value="" ${sel === '' ? 'selected' : ''}>Hồ sơ gốc (tab Danh sách nhân viên)</option>` : '';
  S.kys.forEach((k) => {
    h += `<option value="${k.ky}" ${k.ky === sel ? 'selected' : ''}>Kỳ ${fmtM(k.ky)} – ${esc(k.trangThai)}</option>`;
  });
  return h;
}
function kyBadge(t) { return `<span class="badge ${t === 'Đã chốt' ? 'closed' : t === 'Chờ duyệt' ? 'warn' : 'open'}">${esc(t)}</span>`; }
// Báo kết quả gửi email thông báo (trả về từ server ở trường `email`)
function emailToast(e) {
  if (!e) return;
  if (e.loi) toast('Thao tác đã xong nhưng KHÔNG gửi được email thông báo: ' + e.loi, 'err');
  else if (e.gui) toast(`Đã gửi email thông báo cho ${e.gui} người.`, 'ok');
}
// Hộp nhập nội dung nhiều dòng (lý do, ghi chú…) dùng chung cho các bước duyệt
function lyDoForm(title, label, placeholder, required, btnText, btnClass, onOk) {
  S._lyDoOk = onOk;
  openModal(title, `<form id="lyDoF" onsubmit="return false"><label class="full" style="display:flex;flex-direction:column;gap:6px">
      <span class="${required ? 'req' : ''}">${label}</span>
      <textarea name="noiDung" rows="6" style="width:100%;resize:vertical" placeholder="${esc(placeholder || '')}"></textarea>
      <span class="small muted">Có thể xuống dòng (Enter) để ghi rõ từng ý.</span></label></form>`,
    `<button class="btn" onclick="closeModal()">Hủy</button>
     <button class="btn ${btnClass || 'pri'}" onclick="(function(){const v=formData('lyDoF').noiDung.trim();
       if(${required ? 'true' : 'false'} && !v) return toast('Vui lòng nhập nội dung.','err'); S._lyDoOk(v);})()">${btnText}</button>`);
}
function isRole(...r) { return S.user && r.includes(S.user.role); }
// Quyền theo ma trận phân quyền (Admin luôn đủ quyền)
function can(p) { return !!S.user && (S.user.role === 'Admin' || !!(S.user.perms || {})[p]); }
// Tiêu đề báo cáo / tiêu đề bảng theo Thiết lập → Tiêu đề báo cáo (thiếu thì lấy mặc định, cuối cùng là chính mã)
function td(key) {
  const v = (S.tieuDe || {})[key];
  if (v) return v;
  const d = (S.tieuDeList || []).find((x) => x.ma === key);
  return d ? d.macDinh : key;
}
function latestKy() { return S.kys.length ? S.kys[0].ky : ''; }
function latestOpenKy() { const k = S.kys.find((x) => x.trangThai !== 'Đã chốt'); return k ? k.ky : latestKy(); }

function getActiveUserEmail() {
  try { return localStorage.getItem("bhxh_user_email") || ""; } catch (e) { return ""; }
}
function setActiveUserEmail(email) {
  try {
    if (email) localStorage.setItem("bhxh_user_email", email);
    else localStorage.removeItem("bhxh_user_email");
  } catch (e) {}
}
async function switchUser(email) {
  setActiveUserEmail(email);
  S.cache = {};
  S.pqm = null;
  await boot();
  toast("Đã chuyển tài khoản: " + email, "ok");
}
function appConfirm(msg) {
  return new Promise((resolve) => {
    const cm = $("confirmModal");
    const body = $("confirmBody");
    const okBtn = $("confirmOkBtn");
    const cancelBtn = $("confirmCancelBtn");
    const closeBtn = $("confirmCloseBtn");
    if (!cm || !body || !okBtn || !cancelBtn) {
      resolve(true);
      return;
    }
    body.textContent = msg;
    cm.classList.remove("hidden");
    const done = (val) => {
      cm.classList.add("hidden");
      okBtn.onclick = null;
      cancelBtn.onclick = null;
      if (closeBtn) closeBtn.onclick = null;
      resolve(val);
    };
    okBtn.onclick = () => done(true);
    cancelBtn.onclick = () => done(false);
    if (closeBtn) closeBtn.onclick = () => done(false);
  });
}
async function api(fn, ...args) {
  const email = getActiveUserEmail();
  const headers = { "Content-Type": "application/json", ...getAuthHeaders() };
  if (email) headers["X-User-Email"] = email;
  const resp = await fetch("/api/rpc/" + encodeURIComponent(fn), {
    method: "POST",
    credentials: "same-origin",
    headers,
    body: JSON.stringify({ args }),
  });
  const json = await resp.json().catch(() => ({}));
  if (resp.status === 401) {
    notifySessionExpired();
  }
  if (!resp.ok || json.ok === false) {
    throw new Error((json && json.error) || ("Lỗi máy chủ (" + resp.status + ")"));
  }
  return json.data;
}
let busyCount = 0;
function busy(on) { busyCount += on ? 1 : -1; $('busy').classList.toggle('on', busyCount > 0); }
async function run(fn, ...args) {
  busy(true);
  const t0 = performance.now();
  try {
    const r = await api(fn, ...args);
    if (r && r.__t) console.log('[BHXH] ' + fn + ' – chi tiết từng bước phía server (ms):', r.__t);
    return r;
  }
  catch (e) { toast((e && e.message) || String(e), 'err'); throw e; }
  finally { busy(false); console.log('[BHXH] ' + fn + ': ' + Math.round(performance.now() - t0) + ' ms (tổng cả round-trip)'); }
}
// Giống run(), nhưng không hiện overlay bận/toast lỗi – dùng để tải lại ngầm phía sau dữ liệu cũ đang hiển thị
// (xem swrFetch). Lỗi (vd. mất kết nối) chỉ im lặng bỏ qua vì màn hình vẫn còn dữ liệu cũ để xem.
async function runBg(fn, ...args) {
  try { return await api(fn, ...args); } catch (e) { console.error(fn, e); return undefined; }
}
/**
 * Tải dữ liệu cho 1 màn hình/tab theo kiểu "hiện ngay, cập nhật sau" (stale-while-revalidate):
 * nếu đã có dữ liệu cũ của đúng khóa (key) này trong S.cache, gọi onData(dữ liệu cũ) NGAY để hiển thị
 * tức thì – không phải chờ mạng – rồi mới âm thầm tải lại ở hậu trường (không hiện overlay bận) và gọi lại
 * onData(dữ liệu mới) khi xong, để màn hình luôn phản ánh đúng dữ liệu mới nhất trên Sheet.
 * Nếu CHƯA có dữ liệu cũ (lần đầu mở khóa này), gọi onLoading() rồi tải kiểu chặn (có overlay bận) như cũ.
 * key nên gồm cả các tham số ảnh hưởng tới dữ liệu (kỳ, khoảng ngày, bộ lọc phía server…).
 */
async function swrFetch(key, fetchArgs, onData, onLoading) {
  const hit = S.cache[key];
  if (hit !== undefined) {
    onData(hit, true);
    const fresh = await runBg(...fetchArgs);
    if (fresh !== undefined) { S.cache[key] = fresh; onData(fresh, false); }
    return hit;
  }
  if (onLoading) onLoading();
  const d = await run(...fetchArgs);
  S.cache[key] = d;
  onData(d, false);
  return d;
}
// Xoá cache của mọi dữ liệu gắn với 1 kỳ cụ thể (Nhân viên, Truy thu, các bảng Báo cáo theo kỳ) sau khi
// có thao tác làm thay đổi dữ liệu kỳ đó (Tính/Chốt/Mở lại/Tạo/Xóa kỳ, lưu/xóa NV, lưu/xóa truy thu…) –
// để lần tải tiếp theo lấy đúng dữ liệu mới ngay, không hiện thoáng qua dữ liệu cũ rồi mới cập nhật.
// Các bảng theo khoảng ngày (Tổng hợp, Theo nhân sự, Tổng quan) luôn bị xoá hết vì khó biết khoảng nào
// chứa kỳ này – chi phí giữ cache sai còn tốn hơn việc tải lại 1 lần.
function invalidateKyCache(ky) {
  ['nv:', 'tt:', 'baocaochi:', 'cd:', 'biendong:'].forEach((p) => { delete S.cache[p + ky]; });
  Object.keys(S.cache).forEach((k) => { if (k.startsWith('dash:') || k.startsWith('tonghop:') || k.startsWith('nhansu:')) delete S.cache[k]; });
}
// Nhân viên có thể sửa ở hồ sơ gốc ('') hoặc ở 1 kỳ cụ thể, và khi sửa ở kỳ mới nhất thì hồ sơ gốc cũng
// được cập nhật theo (xem apiSaveNV) – nên xoá cache của cả 3 nơi này để chắc chắn đồng bộ.
function invalidateNVCache() {
  invalidateKyCache(S.nvData ? S.nvData.ky : '');
  invalidateKyCache('');
  if (S.kys.length) invalidateKyCache(S.kys[0].ky);
}
function act(fn) { return fn().catch(() => {}); }
function toast(msg, type) {
  const d = document.createElement('div');
  d.className = 'toast ' + (type || '');
  d.textContent = msg;
  $('toast').appendChild(d);
  setTimeout(() => d.remove(), type === 'err' ? 8000 : 4000);
}
function openModal(title, body, foot) {
  $('modalTitle').textContent = title;
  $('modalBody').innerHTML = `<div class="modal-body">${body}</div>` + (foot ? `<div class="modal-foot">${foot}</div>` : '');
  $('modal').classList.remove('hidden');
}
function closeModal() { $('modal').classList.add('hidden'); }
function formData(id) {
  const o = {};
  $(id).querySelectorAll('[name]').forEach((el) => { o[el.name] = el.type === 'checkbox' ? el.checked : el.value; });
  return o;
}
function download(res) {
  const bin = atob(res.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: res.mime }));
  const a = document.createElement('a');
  a.href = url; a.download = res.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function xuat(loai, thamSo, format) {
  act(async () => {
    const res = await run('apiXuat', loai, thamSo, format);
    try { download(res); } catch (e) { toast('Không tạo được file tải về: ' + ((e && e.message) || e), 'err'); throw e; }
    toast('Đã xuất file.', 'ok');
  });
}

// ---------- Khởi động ----------
const NAV = [
  ['tongquan', 'Tổng quan', 'tq_xem'], ['ky', 'Kỳ BHXH'], ['nhanvien', 'Nhân viên'], ['truythu', 'Truy thu'],
  ['baocao', 'Báo cáo', 'bc_xem'], ['thietlap', 'Thiết lập', 'tl_xem'], ['nhatky', 'Nhật ký', 'nk_xem']
];
async function boot() {
  try {
    const d = await api('apiBootstrap');
    Object.assign(S, d);
    let usersList = [];
    try {
      const uResp = await fetch("/api/users", { credentials: "same-origin", headers: getAuthHeaders() });
      if (uResp.status === 401) notifySessionExpired();
      const uJson = await uResp.json();
      usersList = uJson.users || [];
    } catch (e) {}
    if (usersList.length > 1) {
      $("userBox").innerHTML = `<b>${esc(S.user.hoTen)}</b>
        <select class="user-switch no-print" title="Chuyển tài khoản để kiểm tra phân quyền" onchange="switchUser(this.value)">
          ${usersList.map((u) => `<option value="${esc(u.email)}" ${u.email === S.user.email ? "selected" : ""}>${esc(u.email)} (${esc(u.vaiTro)})</option>`).join("")}
        </select>`;
    } else {
      $("userBox").innerHTML = `<b>${esc(S.user.hoTen)}</b>${esc(S.user.email)} · ${esc(S.user.role)}`;
    }
    const navs = NAV.filter((n) => !n[2] || can(n[2]));
    $('nav').innerHTML = navs.map((n) => `<button data-v="${n[0]}" onclick="go('${n[0]}')">${n[1]}</button>`).join('');
    go(navs[0][0]);
    setTimeout(prefetchTabs, 1500);
  } catch (e) {
    V().innerHTML = `<div class="alert bad"><b>Không thể mở ứng dụng.</b><br>${esc(e.message || e)}</div>`;
  }
}
// Sau khi mở trang, âm thầm tải sẵn dữ liệu các tab hay dùng nhất (lần lượt, không hiện overlay bận) vào bộ nhớ
// tạm – để lần ĐẦU bấm sang các tab này cũng hiện ngay, không phải chờ. Bỏ qua tab đã có dữ liệu.
async function prefetchTabs() {
  if (!S.kys.length) return;
  const ky = latestKy(), kyMo = latestOpenKy();
  const jobs = [
    ['ky-list', ['apiListKy']],
    ['nv:' + ky, ['apiNhanVien', ky]],
    ['tt:' + kyMo, ['apiTruyThu', kyMo]],
    ['baocaochi:' + ky, ['apiBaoCaoChiTiet', ky]]
  ].filter((j) => can('bc_xem') || j[0].indexOf('baocaochi:') !== 0);
  for (const [key, args] of jobs) {
    if (S.cache[key] !== undefined) continue;
    const d = await runBg(...args);
    if (d !== undefined && S.cache[key] === undefined) S.cache[key] = d;
  }
}
function go(v) {
  S.view = v;
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('active', b.dataset.v === v));
  closeModal();
  ({ tongquan: vTongQuan, ky: vKy, nhanvien: vNhanVien, truythu: vTruyThu, baocao: vBaoCao, thietlap: vThietLap, nhatky: vNhatKy }[v])();
}
async function refreshKys() { S.kys = await api('apiListKy'); S.cache['ky-list'] = S.kys; }
// Các danh mục (Khoản trích đóng, Mã phân loại, Tỉ lệ Công đoàn, Phòng ban, Thông tin chung) chỉ tải lúc mở trang.
// Bấm nút này để nạp lại từ máy chủ mà không cần tải lại cả trang.
async function refreshDanhMuc() {
  act(async () => {
    await run('apiLamMoiCache'); // bỏ mọi kết quả đang nhớ tạm phía server, đọc lại toàn bộ từ máy chủ
    S.cache = {};
    const d = await run('apiBootstrap');
    Object.assign(S, d);
    toast('Đã làm mới toàn bộ dữ liệu từ máy chủ.', 'ok');
    go(S.view);
  });
}

// =====================================================================
// TỔNG QUAN
// =====================================================================
function vTongQuan() {
  // Không cần gọi server để biết đã có kỳ nào chưa – S.kys đã có sẵn từ lúc mở trang (apiBootstrap).
  let h = `<div class="ex-head"><h2>Tổng quan nhân sự &amp; BHXH</h2>${S.info.tenCty ? `<span class="ex-brand">${esc(S.info.tenCty)}</span>` : ''}</div>`;
  if (!S.kys.length) {
    h += `<div class="alert info"><b>Chưa có kỳ BHXH nào.</b> Các bước bắt đầu:
      <ol class="steps"><li>Kiểm tra <b>Thiết lập</b>: Thông tin chung, Khoản trích đóng, Mã phân loại, Phòng ban.</li>
      <li>Nhập danh sách nhân viên vào <b>Nhân viên → Hồ sơ gốc</b> (hoặc dán trực tiếp vào tab "Danh sách nhân viên" trên Google Sheet).</li>
      <li>Admin vào <b>Kỳ BHXH</b> tạo kỳ đầu tiên, rồi bấm <b>Tính</b>.</li></ol></div>`;
    V().innerHTML = h;
    return;
  }
  V().innerHTML = h + '<div id="dashArea"></div>';
  if (!S.dashTuKy) S.dashTuKy = S.kys[S.kys.length - 1].ky;
  if (!S.dashDenKy) S.dashDenKy = S.kys[0].ky;
  loadDashboard();
}
async function loadDashboard() {
  const area = $('dashArea'); if (!area) return;
  const key = 'dash:' + S.dashTuKy + '|' + S.dashDenKy + '|' + (S.dashPB || '');
  try {
    await swrFetch(key, ['apiDashboard', S.dashTuKy, S.dashDenKy, S.dashPB], (d) => {
      S.dashData = d; S.dashTuKy = d.tuKy; S.dashDenKy = d.denKy;
      renderDashboard();
    }, () => { area.innerHTML = '<div class="card muted">Đang tải biểu đồ…</div>'; });
  } catch (e) { area.innerHTML = ''; }
}
function renderDashboard() {
  const d = S.dashData; const area = $('dashArea'); if (!d || !area) return;
  const labels = d.months.map((m) => fmtM(m.ky));
  const seriesQL = [{ label: 'Quỹ lương đóng', color: EX_NAM, values: d.months.map((m) => m.quyLuong) }];
  const seriesTurnover = [
    { label: 'Tăng mới', color: EX_NU, values: d.months.map((m) => m.tangMoi || 0) },
    { label: 'Nghỉ việc', color: '#C49C57', values: d.months.map((m) => m.nghiViec || 0) }
  ];
  const thieuKyGoc = d.months.length > 0 && d.months[0].tangMoi === null;
  const t = d.tom;
  const pbTxt = S.dashPB ? ' – ' + esc(S.dashPB) : '';
  const khoang = `${fmtM(d.tuKy)} – ${fmtM(d.denKy)}`;
  const kpi = (val, lab, icon, aVal, aLab, bVal, bLab, note) => `<div class="ex-kpi">
      <div class="ex-big">${val}</div><div class="ex-lab">${lab}</div>
      <div class="ex-icon">${icon}</div>
      <div class="ex-split"><div><b>${aVal}</b><span>${aLab}</span></div><div><b>${bVal}</b><span>${bLab}</span></div></div>
      <div class="ex-note">${note || '&nbsp;'}</div></div>`;
  const legendGT = chartLegend([{ label: 'Nữ', color: EX_NU }, { label: 'Nam', color: EX_NAM }]);
  const chuaRo = (o) => (o.khac ? `${fmt(o.khac)} NV chưa nhập giới tính` : '');
  const fmtTien = (v) => (v >= 1e9 ? (v / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' tỷ' : fmt(v));
  const seriesCP = [
    { label: 'NLĐ đóng', color: EX_NU, values: d.months.map((m) => m.tongNLD || 0) },
    { label: 'DN đóng', color: EX_NAM, values: d.months.map((m) => m.tongDN || 0) }
  ];
  const h = `<div class="card ex-filter"><div class="row">
      <label class="small">Từ kỳ <input type="month" value="${S.dashTuKy}" onchange="S.dashTuKy=this.value;loadDashboard()"></label>
      <label class="small">Đến kỳ <input type="month" value="${S.dashDenKy}" onchange="S.dashDenKy=this.value;loadDashboard()"></label>
      <label class="small">Phòng ban <select onchange="S.dashPB=this.value;loadDashboard()">${opt(S.phongBan, S.dashPB, 'Tất cả phòng ban')}</select></label>
      <span class="spacer"></span><span class="small muted">Nhân sự tính tại kỳ ${fmtM(d.denKy)} · Tăng mới / Chi phí / Nghỉ việc cộng dồn ${khoang}</span>
    </div></div>
    ${thieuKyGoc ? '<div class="alert warn small">Không có kỳ trước để so sánh cho tháng đầu tiên trong khoảng đã chọn – Tăng mới của tháng đó chưa được tính.</div>' : ''}
    ${t.nghiViec.thieuNgayNghi ? `<div class="alert warn small">Có <b>${fmt(t.nghiViec.thieuNgayNghi)}</b> NV đã thôi đóng BHXH trong khoảng đã chọn nhưng <b>chưa nhập Ngày nghỉ việc</b> nên chưa được tính vào Nghỉ việc. Nếu họ đã nghỉ việc, hãy bổ sung Ngày nghỉ việc ở tab Nhân viên (nếu chỉ tạm dừng đóng, như thai sản, thì không cần).</div>` : ''}
    <div class="ex-grid">
      <div class="ex-col">
        <div class="ex-pill ex-c1">Nhân sự</div>
        ${kpi(fmt(t.nhanSu.tong), 'NV đang đóng BHXH', exIcon('nhansu'), fmt(t.nhanSu.nu), 'Nữ', fmt(t.nhanSu.nam), 'Nam', chuaRo(t.nhanSu))}
        <div class="ex-chart"><h4>Nhân sự theo phòng ban${pbTxt}</h4>${legendGT}${chartStackPB(t.nhanSu.theoPB)}</div>
      </div>
      <div class="ex-col">
        <div class="ex-pill ex-c2">Tăng mới</div>
        ${kpi(fmt(t.tangMoi.tong), 'NV tăng mới', exIcon('tangmoi'), fmt(t.tangMoi.nu), 'Nữ', fmt(t.tangMoi.nam), 'Nam', chuaRo(t.tangMoi))}
        <div class="ex-chart"><h4>Tăng mới theo phòng ban${pbTxt}</h4>${chartHBarPB(t.tangMoi.theoPB, EX_NAM)}</div>
      </div>
      <div class="ex-col">
        <div class="ex-pill ex-c3">Chi phí BHXH</div>
        ${kpi(fmtTien(t.chiPhi.tong), 'Tổng trích đóng (VNĐ)', exIcon('chiphi'), fmtTien(t.chiPhi.nld), 'NLĐ đóng', fmtTien(t.chiPhi.dn), 'DN đóng', 'Không gồm truy thu/thoái thu')}
        <div class="ex-chart"><h4>Chi phí BHXH theo tháng${pbTxt}</h4>${chartLegend(seriesCP)}${chartAreaMonths(labels, seriesCP)}</div>
      </div>
      <div class="ex-col">
        <div class="ex-pill ex-c4">Nghỉ việc</div>
        ${kpi(fmt(t.nghiViec.tong), 'NV nghỉ việc', exIcon('nghiviec'), fmt(t.nghiViec.nu), 'Nữ', fmt(t.nghiViec.nam), 'Nam', [chuaRo(t.nghiViec), 'Theo ngày nghỉ việc'].filter(String).join(' · '))}
        <div class="ex-chart"><h4>Nghỉ việc theo phòng ban${pbTxt}</h4>${chartDonutPB(t.nghiViec.theoPB)}</div>
      </div>
    </div>
    <div class="ex-section"><span>Xu hướng theo tháng</span><span class="muted small">${khoang}${pbTxt}</span></div>
    <div class="ex-grid2">
      <div class="ex-chart"><h4>Biến động quỹ lương đóng</h4>
        <div class="muted small">Tổng lương đóng BHXH của NV đang đóng mỗi tháng</div>
        ${chartAreaMonths(labels, seriesQL, { width: 700, height: 250, maxLabels: 12 })}</div>
      <div class="ex-chart"><h4>Tăng mới / Nghỉ việc theo tháng</h4>${chartLegend(seriesTurnover)}
        ${chartGroupedBar(labels, seriesTurnover, { height: 250 })}</div>
    </div>
    <div class="ex-section"><span>Cơ cấu nhân sự tại kỳ ${fmtM(d.denKy)}</span><span class="muted small">${fmt(d.tongNVCuoiKy)} NV đang đóng${pbTxt}</span></div>
    <div class="ex-grid2">
      <div class="ex-chart"><h4>Nhân viên theo thâm niên</h4>
        ${chartBar(d.seniority.map((b) => ({ label: b.label, value: b.count })), { color: EX_NAM, width: 700, height: 240 })}</div>
      <div class="ex-chart"><h4>Số lượng nhân sự theo mã phân loại</h4>
        ${chartHBarPB(d.byMaPL.slice().sort((a, b) => b.count - a.count).map((b) => ({ phongBan: b.maPL, tong: b.count })), EX_NU, { width: 700, rowH: Math.max(24, Math.min(60, Math.floor(220 / Math.max(1, d.byMaPL.length)))) })}</div>
    </div>`;
  area.innerHTML = h;
}

// =====================================================================
// KỲ BHXH
// =====================================================================
async function vKy() {
  try {
    await swrFetch('ky-list', ['apiListKy'], (d) => { S.kys = d; renderKy(); },
      () => { V().innerHTML = '<h2>Kỳ BHXH</h2><div class="card muted">Đang tải…</div>'; });
  } catch (e) { toast(e.message, 'err'); }
}
function renderKy() {
  const def = S.kys.length ? nextMonth(S.kys[0].ky) : S.today;
  let h = '<h2>Kỳ BHXH</h2>';
  if (can('ky_tao')) {
    h += `<div class="card"><h3>Tạo kỳ mới</h3><div class="row">
      <input type="month" id="newKy" value="${def}">
      <button class="btn pri" onclick="taoKy()">＋ Tạo kỳ</button>
      <span class="muted small">${S.kys.length ? 'Dữ liệu NV sẽ sao chép từ kỳ ' + fmtM(S.kys[0].ky) + ' (bỏ NV đã dừng đóng) và bổ sung NV mới trong hồ sơ gốc.'
        : 'Kỳ đầu tiên lấy dữ liệu từ tab "Danh sách nhân viên" (hồ sơ gốc).'}</span></div></div>`;
  }
  h += `<div class="card"><div class="tbl-wrap"><table><thead><tr><th>Kỳ</th><th>Trạng thái</th><th>Tạo</th><th>Lần tính gần nhất</th>
    <th>Chốt</th><th></th></tr></thead><tbody>`;
  if (!S.kys.length) h += '<tr><td colspan="6" class="muted">Chưa có kỳ nào.</td></tr>';
  S.kys.forEach((k, i) => {
    const open = k.trangThai === 'Đang mở';
    const cho = k.trangThai === 'Chờ duyệt';
    const isLatest = i === 0;
    const ttInfo = cho
      ? `<div class="small muted" style="margin-top:4px">Gửi bởi ${esc(k.nguoiGui)}<br>${esc(k.ngayGui)}</div>`
      : open && k.lyDoTra
        ? `<div class="tra-hs"><b>Bị trả hồ sơ</b> bởi ${esc(k.nguoiTra)} (${esc(k.ngayTra)}):<div class="tra-hs-ly">${esc(k.lyDoTra)}</div></div>`
        : '';
    h += `<tr><td><b>${fmtM(k.ky)}</b></td><td>${kyBadge(k.trangThai)}${ttInfo}</td>
      <td class="small">${esc(k.ngayTao)}<br><span class="muted">${esc(k.nguoiTao)}</span></td>
      <td class="small">${k.ngayTinh ? esc(k.ngayTinh) + '<br><span class="muted">' + esc(k.nguoiTinh) + '</span>' : '<span class="badge warn">Chưa tính</span>'}</td>
      <td class="small">${k.ngayChot ? esc(k.ngayChot) + '<br><span class="muted">' + esc(k.nguoiChot) + '</span>' : ''}</td>
      <td><div class="row">
        ${(open || (cho && can('ky_duyet'))) && can('ky_tinh') ? `<button class="btn sm pri" onclick="tinhKy('${k.ky}')">Tính</button>` : ''}
        ${open && can('ky_guiDeXuat') && !can('ky_duyet') ? `<button class="btn sm ok" onclick="guiDeXuat('${k.ky}')" ${k.ngayTinh ? '' : 'disabled title="Hãy bấm Tính trước"'}>📤 Gửi đề xuất</button>` : ''}
        ${cho && !can('ky_duyet') ? '<span class="badge warn">Đang chờ Admin duyệt – tạm khóa</span>' : ''}
        ${(open || cho) && can('ky_duyet') ? `<button class="btn sm ok" onclick="chotKy('${k.ky}')">${cho ? '✔ Duyệt & chốt kỳ' : 'Chốt kỳ'}</button>` : ''}
        ${cho && can('ky_duyet') ? `<button class="btn sm danger" onclick="traHoSo('${k.ky}')">↩ Trả hồ sơ</button>` : ''}
        ${k.trangThai === 'Đã chốt' && can('ky_moLai') ? `<button class="btn sm warn" onclick="moLaiKy('${k.ky}')">Mở lại kỳ</button>` : ''}
        <button class="btn sm" onclick="S.nvKy='${k.ky}';go('nhanvien')">Nhân viên</button>
        <button class="btn sm" onclick="S.rpKy='${k.ky}';S.rpTab='chitiet';go('baocao')">Bảng tính</button>
        <button class="btn sm" onclick="S.rpKy='${k.ky}';S.rpTab='biendong';go('baocao')">Biến động</button>
        ${isLatest && can('ky_xoa') ? `<button class="btn sm danger" onclick="xoaKy('${k.ky}')">Xóa kỳ</button>` : ''}
      </div></td></tr>`;
  });
  h += '</tbody></table></div></div>';
  V().innerHTML = h;
}
async function taoKy() {
  const ky = $('newKy').value;
  if (!ky) return toast('Chọn tháng cho kỳ mới.', 'err');
  if (!(await appConfirm('Tạo kỳ ' + fmtM(ky) + '?'))) return;
  act(async () => {
    const r = await run('apiTaoKy', ky);
    invalidateKyCache(r.ky);
    toast(`Đã tạo kỳ ${fmtM(r.ky)}: ${r.soNV} NV (nguồn: ${r.nguon}${r.themTuHoSo ? ', thêm ' + r.themTuHoSo + ' NV từ hồ sơ gốc' : ''}).`, 'ok');
    await refreshKys(); vKy();
  });
}
function ketQuaTinh(r, title) {
  openModal(title, `<div class="stats">
      <div class="stat"><div class="lbl">NV đóng / tổng</div><div class="val">${fmt(r.soDong)} / ${fmt(r.soNV)}</div></div>
      <div class="stat"><div class="lbl">NLĐ đóng</div><div class="val">${fmt(r.tongNLD)}</div></div>
      <div class="stat"><div class="lbl">DN đóng</div><div class="val">${fmt(r.tongDN)}</div></div>
      <div class="stat"><div class="lbl">Truy thu NLĐ + DN</div><div class="val">${fmt(r.ttNLD + r.ttDN)}</div></div>
      <div class="stat"><div class="lbl">Tổng phải nộp</div><div class="val">${fmt(r.tongNLD + r.tongDN + r.ttNLD + r.ttDN)}</div></div>
    </div>${r.soCanhBao ? `<div class="alert warn">Có <b>${r.soCanhBao}</b> NV có cảnh báo – xem cột Cảnh báo trong Bảng tính chi tiết.</div>` : ''}`,
    `<button class="btn" onclick="closeModal()">Đóng</button>
     <button class="btn pri" onclick="S.rpKy='${r.ky}';S.rpTab='chitiet';go('baocao')">Xem bảng tính</button>`);
}
function tinhKy(ky) {
  act(async () => { const r = await run('apiTinhKy', ky); invalidateKyCache(ky); await refreshKys(); vKy(); ketQuaTinh(r, 'Kết quả tính kỳ ' + fmtM(ky)); });
}
async function chotKy(ky) {
  if (!(await appConfirm(`Chốt kỳ ${fmtM(ky)}?\n\nApp sẽ tính lại lần cuối rồi KHÓA kỳ. Sau khi chốt không thể sửa; phát sinh cho tháng này phải nhập Truy thu/Thoái thu ở kỳ sau.`))) return;
  act(async () => { const r = await run('apiChotKy', ky); invalidateKyCache(ky); await refreshKys(); vKy(); ketQuaTinh(r, 'Đã chốt kỳ ' + fmtM(ky)); emailToast(r.email); });
}
function guiDeXuat(ky) {
  lyDoForm('Gửi đề xuất duyệt kỳ ' + fmtM(ky),
    'Ghi chú gửi Admin (không bắt buộc)', 'Ví dụ: đã bổ sung 3 NV mới, điều chỉnh lương phòng Kế toán…', false, '📤 Gửi đề xuất', 'ok',
    (ghiChu) => act(async () => {
      const r = await run('apiGuiDeXuat', ky, ghiChu);
      closeModal(); invalidateKyCache(ky); await refreshKys(); vKy();
      toast(`Đã gửi đề xuất duyệt kỳ ${fmtM(ky)}. Kỳ tạm khóa chỉnh sửa trong lúc chờ Admin duyệt.`, 'ok');
      emailToast(r.email);
    }));
}
function traHoSo(ky) {
  lyDoForm('Trả hồ sơ kỳ ' + fmtM(ky),
    'Lý do trả hồ sơ (ghi rõ cần sửa những gì)', '- NV ... chưa đúng mã phân loại\n- Thiếu truy thu tháng ...', true, '↩ Trả hồ sơ', 'danger',
    (lyDo) => act(async () => {
      const r = await run('apiTraHoSo', ky, lyDo);
      closeModal(); invalidateKyCache(ky); await refreshKys(); vKy();
      toast(`Đã trả hồ sơ kỳ ${fmtM(ky)}. Kỳ được mở lại để Nhập liệu sửa.`, 'ok');
      emailToast(r.email);
    }));
}
async function moLaiKy(ky) {
  if (!(await appConfirm(`Mở lại kỳ ${fmtM(ky)}?\n\nKỳ sẽ chuyển về "Đang mở", có thể sửa dữ liệu và bấm Tính lại. Chỉ dùng khi cần điều chỉnh gấp cho kỳ đã chốt.`))) return;
  act(async () => { const r = await run('apiMoLaiKy', ky); invalidateKyCache(ky); await refreshKys(); vKy(); toast(`Đã mở lại kỳ ${fmtM(ky)}. Có thể sửa dữ liệu và bấm Tính lại.`, 'ok'); emailToast(r && r.email); });
}
async function xoaKy(ky) {
  if (!(await appConfirm(`XÓA HẲN kỳ ${fmtM(ky)}?\n\nSẽ xóa toàn bộ dữ liệu NV, kết quả tính và các dòng Truy thu ghi nhận trong kỳ này. KHÔNG THỂ HOÀN TÁC. Chỉ xóa được kỳ mới nhất.`))) return;
  act(async () => { await run('apiXoaKy', ky); invalidateKyCache(ky); await refreshKys(); vKy(); toast(`Đã xóa kỳ ${fmtM(ky)}.`, 'ok'); });
}

// =====================================================================
// NHÂN VIÊN
// =====================================================================
async function vNhanVien() {
  if (S.nvKy === null) S.nvKy = latestKy();
  V().innerHTML = `<h2>Nhân viên</h2>
    <div class="card no-print"><div class="row">
      <select id="nvKy" onchange="S.nvKy=this.value;loadNV()">${kyOpts(S.nvKy, true)}</select>
      <input id="nvQ" placeholder="Tìm mã NV, họ tên, mã BHXH…" oninput="renderNV()" style="min-width:240px">
      <select id="nvPB" onchange="renderNV()">${opt(S.phongBan, '', 'Tất cả phòng ban')}</select>
      <select id="nvPL" onchange="renderNV()">${opt(S.mapl.map((m) => m.ma), '', 'Tất cả mã PL')}</select>
      <select id="nvF" onchange="renderNV()"><option value="">Tất cả</option><option value="dung">Đã nhập tháng dừng đóng</option>
        <option value="thieu">Thiếu mã PL / ngày BHXH</option></select>
      <select id="nvPC" onchange="renderNV()"><option value="">Tất cả phụ cấp</option>
        <option value="pcKN">Đang có PC Kiêm nhiệm</option><option value="pcCV">Đang có PC Chức vụ</option>
        <option value="pcDH">Đang có PC Độc hại</option><option value="pcKhac">Đang có PC Khác</option></select>
      <select id="nvCD" onchange="renderNV()">${opt(S.lists.coKhong, '', 'Tất cả Tham gia công đoàn')}</select>
      <select id="nvGT" onchange="renderNV()">${opt(S.lists.gioiTinh, '', 'Tất cả giới tính')}</select>
      <span class="spacer"></span><span id="nvAdd"></span>
    </div>
    <div class="row no-print" style="margin-top:10px">
      <span class="small muted">Excel/CSV:</span>
      <button class="btn sm" onclick="nvTemplate('xlsx')">⬇ File mẫu (Excel)</button>
      <button class="btn sm" onclick="nvTemplate('csv')">⬇ File mẫu (CSV)</button>
      <button class="btn sm" onclick="nvExport('xlsx')">⬇ Xuất Excel</button>
      <button class="btn sm" onclick="nvExport('csv')">⬇ Xuất CSV</button>
      <span id="nvImportBtn"></span>
    </div>
    <div id="nvNote" class="small muted" style="margin-top:8px"></div></div>
    <div id="nvTbl" class="card muted">Đang tải…</div>`;
  loadNV();
}
async function loadNV() {
  try {
    await swrFetch('nv:' + S.nvKy, ['apiNhanVien', S.nvKy], (d) => { S.nvData = d; afterNVLoaded(); },
      () => { $('nvTbl').className = 'card muted'; $('nvTbl').innerHTML = 'Đang tải…'; });
  } catch (e) { $('nvTbl').innerHTML = ''; }
}
function afterNVLoaded() {
  const d = S.nvData;
  const nutKhoa = !d.ky && can('nv_khoaGoc')
    ? (d.hoSoGocKhoa
      ? '<button class="btn warn" onclick="khoaHoSoGoc(false)" title="Cho phép Thêm/Sửa/Xóa/Nhập file trực tiếp trên hồ sơ gốc">🔓 Mở khóa hồ sơ gốc</button>'
      : '<button class="btn" onclick="khoaHoSoGoc(true)" title="Chặn Thêm/Sửa/Xóa/Nhập file trực tiếp trên hồ sơ gốc để tránh sửa nhầm">🔒 Khóa hồ sơ gốc</button>')
    : '';
  $('nvAdd').innerHTML = `<span class="row">${nutKhoa}${d.editable ? '<button class="btn pri" onclick="nvForm(null)">＋ Thêm nhân viên</button>' : ''}</span>`;
  $('nvImportBtn').innerHTML = d.editable ? '<button class="btn sm pri" onclick="nvImportForm()">⬆ Nhập từ file</button>' : '';
  $('nvNote').innerHTML = d.ky
    ? `Đang xem dữ liệu <b>kỳ ${fmtM(d.ky)}</b> ${kyBadge(d.trangThai)}. ${d.editable ? 'Sửa ở kỳ mới nhất sẽ đồng thời cập nhật hồ sơ gốc.' : d.trangThai === 'Chờ duyệt' ? 'Kỳ đã gửi đề xuất, đang chờ Admin duyệt – tạm khóa chỉnh sửa.' : 'Kỳ đã chốt – chỉ xem.'}`
    : d.hoSoGocKhoa
      ? '<span class="badge bad">🔒 Hồ sơ gốc đang khóa</span> Chỉ xem – để tránh sửa nhầm, mọi thay đổi hãy làm ở <b>kỳ BHXH đang mở</b> (sửa ở kỳ mới nhất sẽ tự cập nhật hồ sơ gốc).'
      : 'Đang xem <b>hồ sơ gốc</b> (tab Danh sách nhân viên). Kỳ đầu tiên sẽ được tạo từ danh sách này.';
  renderNV();
}

async function khoaHoSoGoc(khoa) {
  if (!(await appConfirm(khoa
    ? 'Khóa hồ sơ gốc?\n\nSau khi khóa, không ai (kể cả Admin) Thêm/Sửa/Xóa/Nhập file trực tiếp trên hồ sơ gốc được nữa cho tới khi mở khóa. Sửa nhân viên ở kỳ mới nhất vẫn tự cập nhật hồ sơ gốc như bình thường.'
    : 'Mở khóa hồ sơ gốc?\n\nSau khi mở, có thể Thêm/Sửa/Xóa/Nhập file trực tiếp trên hồ sơ gốc. Nhớ khóa lại khi xong.'))) return;
  act(async () => {
    await run('apiKhoaHoSoGoc', khoa);
    delete S.cache['nv:'];
    toast(khoa ? 'Đã khóa hồ sơ gốc.' : 'Đã mở khóa hồ sơ gốc.', 'ok');
    loadNV();
  });
}

// ---- Import / Xuất / File mẫu ----
function nvTemplate(format) {
  act(async () => { download(await run('apiTemplateNV', format)); toast('Đã tải file mẫu.', 'ok'); });
}
function nvExport(format) {
  act(async () => { download(await run('apiExportNV', S.nvKy, format)); toast('Đã xuất file.', 'ok'); });
}
function nvImportForm() {
  const tabBtn = (k, t) => `<button class="${S.impTab === k ? 'active' : ''}" onclick="S.impTab='${k}';nvImportForm()">${t}</button>`;
  const body = `<div class="alert info">Dữ liệu cần có tối thiểu 2 cột <b>Mã NV</b> và <b>Họ và tên</b>, đặt tên cột giống file mẫu
      (có thể thêm/bớt các cột khác, thứ tự cột tùy ý). Bấm <b>"⬇ File mẫu"</b> ở trên nếu chưa có — file mẫu Excel có kèm sheet
      <b>"Danh mục"</b> liệt kê đúng các giá trị hợp lệ cho <b>Đơn vị_Phòng ban</b>, <b>Mã phân loại</b>, <b>Tham gia công đoàn</b>.
      Dòng có giá trị khác với danh mục đã cấu hình ở các trường này sẽ bị <b>từ chối nhập</b> (báo lỗi theo từng dòng).</div>
    <div class="tabs" style="margin-bottom:12px">${tabBtn('paste', 'Dán trực tiếp')}${tabBtn('file', 'Chọn file')}</div>
    <form id="impF" onsubmit="return false"><div class="form">
      ${S.impTab === 'file'
        ? '<label class="full">Chọn file (.csv, .xlsx, .xls)<input type="file" id="impFile" accept=".csv,.xlsx,.xls"></label>'
        : '<label class="full">Dán dữ liệu (sao chép từ Excel/Google Sheet rồi dán vào đây, hoặc dán nội dung CSV)'
          + '<textarea id="impPaste" rows="10" style="width:100%;font-family:monospace;font-size:12px" placeholder="Mã NV\tHọ và tên\tMức lương chính…"></textarea></label>'}
      <label class="full">Cách nhập<select id="impMode" onchange="impModeChange()">
        <option value="themmoi">Thêm nhân viên mới; nếu Mã NV đã có trong danh sách thì cập nhật toàn bộ thông tin</option>
        <option value="motphan">Chỉ cập nhật các cột có trong dữ liệu (giữ nguyên các cột khác) – không tạo NV mới</option>
        <option value="thaythe">Thay thế hoàn toàn danh sách hiện tại bằng dữ liệu này</option>
      </select></label>
    </div></form>
    <div id="impPartialOpt" style="display:none;margin-top:6px">
      <label class="small"><input type="checkbox" id="impOnlyEmpty"> Chỉ điền vào ô còn trống, không ghi đè dữ liệu đã có</label>
    </div>
    <div id="impWarn" class="alert warn" style="display:none;margin-top:10px">
      <b>Thay thế hoàn toàn</b> sẽ xóa toàn bộ nhân viên đang có (trong phạm vi bạn quản lý) rồi thay bằng dữ liệu này.
      Nếu có bất kỳ dòng lỗi nào, ứng dụng sẽ KHÔNG xóa hay thay đổi gì cả.</div>`;
  openModal('Nhập danh sách nhân viên – ' + (S.nvData.ky ? 'kỳ ' + fmtM(S.nvData.ky) : 'hồ sơ gốc'), body,
    `<button class="btn" onclick="closeModal()">Hủy</button><button class="btn pri" onclick="nvImportSubmit()">Nhập</button>`);
  setTimeout(impModeChange, 0);
}
function impModeChange() {
  const mode = $('impMode').value;
  $('impWarn').style.display = mode === 'thaythe' ? 'block' : 'none';
  $('impPartialOpt').style.display = mode === 'motphan' ? 'block' : 'none';
}
function readFileB64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',').pop());
    r.onerror = () => reject(new Error('Không đọc được file.'));
    r.readAsDataURL(file);
  });
}
async function nvImportSubmit() {
  const mode = $('impMode').value;
  const onlyEmpty = mode === 'motphan' && $('impOnlyEmpty').checked;
  const label = mode === 'thaythe' ? 'Thay thế hoàn toàn danh sách hiện tại bằng dữ liệu này?' : '';
  if (label && !(await appConfirm(label))) return;
  if (S.impTab === 'file') {
    const f = $('impFile').files[0];
    if (!f) return toast('Chưa chọn file.', 'err');
    act(async () => {
      const b64 = await readFileB64(f);
      const r = await run('apiImportNV', S.nvData.ky, mode, b64, f.name, onlyEmpty);
      invalidateNVCache(); closeModal(); nvImportResult(r); loadNV();
    });
  } else {
    const text = $('impPaste').value;
    if (!text.trim()) return toast('Chưa dán dữ liệu.', 'err');
    act(async () => {
      const r = await run('apiImportNVText', S.nvData.ky, mode, text, onlyEmpty);
      invalidateNVCache(); closeModal(); nvImportResult(r); loadNV();
    });
  }
}
function nvImportResult(r) {
  let h = `<div class="stats">
    <div class="stat"><div class="lbl">Tổng dòng trong file</div><div class="val">${r.total}</div></div>
    <div class="stat"><div class="lbl">${r.mode === 'motphan' ? 'Đã cập nhật' : 'Thêm mới'}</div><div class="val">${r.mode === 'motphan' ? r.updated : r.added}</div></div>
    ${r.mode !== 'motphan' ? `<div class="stat"><div class="lbl">Cập nhật</div><div class="val">${r.updated}</div></div>` : ''}
    ${r.deleted ? `<div class="stat"><div class="lbl">Đã xóa (thay thế)</div><div class="val">${r.deleted}</div></div>` : ''}
    ${r.skipped ? `<div class="stat"><div class="lbl">Không đổi (đã có dữ liệu)</div><div class="val">${r.skipped}</div></div>` : ''}
  </div>
  ${r.cols ? `<div class="small muted" style="margin-bottom:10px">Cột đã cập nhật: ${r.cols.join(', ')}</div>` : ''}`;
  if (r.errors && r.errors.length) {
    h += `<div class="alert ${r.mode === 'thaythe' ? 'bad' : 'warn'}">${r.mode === 'thaythe'
      ? 'Không có gì được thay đổi vì file có dòng lỗi. Hãy sửa các dòng dưới đây rồi nhập lại.'
      : r.errors.length + ' dòng bị bỏ qua vì lỗi:'}</div>
      <div class="tbl-wrap" style="max-height:260px"><table><thead><tr><th>Dòng</th><th>Mã NV</th><th>Lỗi</th></tr></thead><tbody>
      ${r.errors.map((e) => `<tr><td>${e.line}</td><td>${esc(e.maNV)}</td><td class="warn-txt">${esc(e.message)}</td></tr>`).join('')}
      </tbody></table></div>`;
  } else {
    h += '<div class="alert info">Nhập file thành công, không có lỗi.</div>';
  }
  openModal('Kết quả nhập file', h, '<button class="btn pri" onclick="closeModal()">Đóng</button>');
}
function renderNV() {
  const d = S.nvData; if (!d) return;
  const q = ($('nvQ').value || '').toLowerCase().trim(), pb = $('nvPB').value, pl = $('nvPL').value, f = $('nvF').value, pc = $('nvPC').value;
  const cd = $('nvCD').value, gt = $('nvGT').value;
  const rows = d.rows.filter((r) => (!q || [r.maNV, r.hoTen, r.maBHXH].join(' ').toLowerCase().includes(q))
    && (!pb || r.phongBan === pb)
    && (!pl || r.maPL === pl)
    && (!f || (f === 'dung' ? !!r.thangDung : (!r.maPL || !r.ngayBHXH)))
    && (!pc || Number(r[pc]) > 0)
    && (!cd || r.congDoan === cd)
    && (!gt || r.gioiTinh === gt))
    .sort((a, b) => (a.phongBan + a.maNV).localeCompare(b.phongBan + b.maNV, 'vi'));
  const tong = rows.reduce((s, r) => s + (Number(r.luongDong) || 0), 0);
  const sumCol = (k) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  let h = `<div class="row between" style="margin-bottom:8px"><span><b>${rows.length}</b> / ${d.rows.length} nhân viên</span>
    <span class="muted">Tổng lương đóng: <b>${fmt(tong)}</b></span></div>
    <div class="tbl-wrap"><table><thead><tr><th>Mã NV</th><th>Họ và tên</th><th>Mã số BHXH</th><th>Phòng ban</th><th>Chức danh</th>
    <th>Bắt đầu BHXH</th><th>Tháng dừng</th>
    <th class="num">Mức lương chính</th><th class="num">PC Kiêm nhiệm</th><th class="num">PC Chức vụ</th><th class="num">PC Độc hại</th><th class="num">PC Khác</th>
    <th class="num">Lương đóng</th><th>Mã PL</th><th>CĐ</th><th></th></tr></thead><tbody>`;
  if (!rows.length) h += '<tr><td colspan="15" class="muted">Không có dữ liệu.</td></tr>';
  rows.forEach((r) => {
    const stop = r.thangDung && (!d.ky || r.thangDung <= d.ky);
    const locked = r.khoa && !r.moKhoa;
    h += `<tr class="${stop ? 'off' : ''}"><td>${esc(r.maNV)}</td><td><b>${esc(r.hoTen)}</b></td><td>${esc(r.maBHXH)}</td>
      <td>${esc(r.phongBan)}</td><td>${esc(r.chucDanh)}</td><td>${fmtD(r.ngayBHXH) || '<span class="warn-txt">Thiếu</span>'}</td>
      <td>${fmtM(r.thangDung)}</td>
      <td class="num">${fmt(r.luongChinh)}</td><td class="num">${fmt(r.pcKN)}</td><td class="num">${fmt(r.pcCV)}</td><td class="num">${fmt(r.pcDH)}</td><td class="num">${fmt(r.pcKhac)}</td>
      <td class="num">${fmt(r.luongDong)}</td><td>${esc(r.maPL) || '<span class="warn-txt">Thiếu</span>'}</td>
      <td>${esc(r.congDoan)}</td>
      <td><div class="row">${locked ? '<span class="badge bad" title="' + esc(nvKhoaTitle(r)) + '">Đã khóa</span>' : ''}
      <button class="btn sm" onclick="nvForm('${esc(r.maNV)}')">${d.editable ? 'Sửa' : 'Xem'}</button>
      ${d.editable && can('nv_xoa') ? `<button class="btn sm danger" onclick="nvDel('${esc(r.maNV)}')">Xóa</button>` : ''}</div></td></tr>`;
  });
  if (rows.length) h += `<tr class="total"><td colspan="7">TỔNG CỘNG</td>
    <td class="num">${fmt(sumCol('luongChinh'))}</td><td class="num">${fmt(sumCol('pcKN'))}</td><td class="num">${fmt(sumCol('pcCV'))}</td>
    <td class="num">${fmt(sumCol('pcDH'))}</td><td class="num">${fmt(sumCol('pcKhac'))}</td><td class="num">${fmt(tong)}</td><td colspan="3"></td></tr>`;
  $('nvTbl').className = 'card';
  $('nvTbl').innerHTML = h + '</tbody></table></div>';
}
function nvKhoaTitle(r) {
  return r.moKhoa ? 'Đã được duyệt mở khóa' : 'Nhân viên đã nghỉ việc (dừng đóng từ ' + fmtM(r.thangDung) + '), gửi yêu cầu để mở khóa.';
}
async function nvForm(maNV) {
  if (isRole('Admin') && !S.pq.length) {
    try { busy(true); S.pq = await run('apiPhanQuyen'); } catch (e) { toast(e.message, 'err'); S.pq = []; } finally { busy(false); }
  }
  const d = S.nvData;
  const r = maNV ? d.rows.find((x) => x.maNV === maNV) : { congDoan: 'Không', emailQL: can('nv_tatCa') ? '' : S.user.email };
  const locked = !!(r.khoa && !r.moKhoa && !can('yc_duyet') && can('yc_gui') && d.editable);
  const ro = !d.editable || locked;
  const dis = ro ? 'disabled' : '';
  const plList = S.mapl.filter((m) => m.trangThai !== 'Ngừng áp dụng' || m.ma === r.maPL).map((m) => m.ma);
  const inp = (name, label, type, extra) => `<label class="${extra && extra.includes('req') ? '' : ''}"><span class="${extra && extra.includes('req') ? 'req' : ''}">${label}</span>
    <input name="${name}" type="${type || 'text'}" value="${esc(r[name] === 0 && type === 'number' ? '' : (r[name] ?? ''))}" ${dis} ${extra && extra.includes('ro') ? 'readonly' : ''} ${type === 'number' ? 'min="0" step="1" oninput="nvSum()"' : ''}></label>`;
  const money = (name, label, extra) => `<label class="${extra && extra.includes('req') ? '' : ''}"><span class="${extra && extra.includes('req') ? 'req' : ''}">${label}</span>
    <input name="${name}" type="text" inputmode="numeric" value="${moneyVal(r[name])}" ${dis} oninput="onMoneyInput(this);nvSum()"></label>`;
  const body = `${locked ? `<div class="alert bad">Nhân viên này đã nghỉ việc (dừng đóng từ ${fmtM(r.thangDung)}) và hồ sơ đã bị khóa.
    Hãy gửi yêu cầu mở khóa kèm lý do để Admin xét duyệt.</div>` : ''}
    <form id="nvF1" onsubmit="return false"><div class="form">
    ${inp('maNV', 'Mã NV', 'text', maNV ? 'req ro' : 'req')}
    ${inp('hoTen', 'Họ và tên', 'text', 'req')}
    ${inp('maBHXH', 'Mã số BHXH')}
    ${inp('ngaySinh', 'Ngày sinh', 'date')}
    <label>Giới tính<select name="gioiTinh" ${dis}>${opt(S.lists.gioiTinh, r.gioiTinh || '', '— Chọn —')}</select></label>
    <label>Đơn vị_Phòng ban<select name="phongBan" ${dis}>${opt(S.phongBan, r.phongBan || '', '— Chọn —')}</select></label>
    ${inp('chucDanh', 'Chức danh')}
    ${inp('ngayVao', 'Ngày vào làm', 'date')}
    ${inp('ngayBHXH', 'Ngày bắt đầu BHXH', 'date')}
    ${inp('ngayNghi', 'Ngày nghỉ việc', 'date')}
    ${inp('thangDung', 'Tháng dừng đóng (tháng đầu tiên KHÔNG đóng)', 'month')}
    ${money('luongChinh', 'Mức lương chính')}
    ${money('pcKN', 'PC Kiêm nhiệm')}
    ${money('pcCV', 'PC Chức vụ')}
    ${money('pcDH', 'PC Độc hại')}
    ${money('pcKhac', 'PC Khác')}
    <label>Lương đóng BHXH (tự tính)<input id="nvLD" readonly value="${fmt(r.luongDong)}"></label>
    <label><span class="req">Mã phân loại</span><select name="maPL" ${dis}>${opt(plList, r.maPL || '', '— Chọn —')}</select></label>
    <label>Tham gia công đoàn<select name="congDoan" ${dis}>${opt(['Có', 'Không'], r.congDoan || 'Không')}</select></label>
    <label>Email NV quản lý hồ sơ<select name="emailQL" ${dis} ${isRole('Admin') ? '' : 'disabled'}>${opt((S.pq || []).map((p) => p.email), r.emailQL || '', '— Không chọn —')}</select></label>
    <label class="full">Ghi chú<input name="ghiChu" value="${esc(r.ghiChu || '')}" ${dis}></label>
  </div></form>`;
  const foot = locked
    ? `<button class="btn" onclick="closeModal()">Đóng</button><button class="btn warn" onclick="ycForm('${esc(r.maNV)}','${esc(r.hoTen)}')">Gửi yêu cầu mở khóa</button>`
    : ro ? '<button class="btn" onclick="closeModal()">Đóng</button>'
    : `<button class="btn" onclick="closeModal()">Hủy</button><button class="btn pri" onclick="nvSave(${maNV ? 'false' : 'true'})">Lưu</button>`;
  openModal(maNV ? 'Nhân viên ' + maNV : 'Thêm nhân viên', body, foot);
}
function ycForm(maNV, hoTen) {
  const body = `<form id="ycF1" onsubmit="return false"><div class="form">
    <label class="full">Nhân viên<input value="${esc(maNV)} – ${esc(hoTen)}" readonly></label>
    <label class="full req">Lý do yêu cầu mở khóa<textarea name="lyDo" rows="4" style="width:100%"></textarea></label>
  </div></form>`;
  openModal('Yêu cầu mở khóa – ' + maNV, body,
    `<button class="btn" onclick="closeModal()">Hủy</button><button class="btn pri" onclick="ycSubmit('${esc(maNV)}')">Gửi yêu cầu</button>`);
}
function ycSubmit(maNV) {
  const o = formData('ycF1');
  if (!o.lyDo || !o.lyDo.trim()) return toast('Vui lòng ghi lý do.', 'err');
  act(async () => {
    const kq = await run('apiYeuCauMoKhoa', maNV, o.lyDo);
    delete S.cache.ycml; invalidateNVCache();
    closeModal();
    toast('Đã gửi yêu cầu mở khóa, chờ Admin duyệt.', 'ok');
    emailToast(kq && kq.email);
    loadNV();
  });
}
function nvSum() {
  const o = formData('nvF1');
  const num = (s) => Number(String(s || '').replace(/[^\d]/g, '')) || 0;
  $('nvLD').value = fmt(['luongChinh', 'pcKN', 'pcCV', 'pcDH', 'pcKhac'].reduce((s, k) => s + num(o[k]), 0));
}
function nvSave(isNew) {
  const o = formData('nvF1');
  ['luongChinh', 'pcKN', 'pcCV', 'pcDH', 'pcKhac'].forEach((k) => { o[k] = Number(String(o[k] || '').replace(/[^\d-]/g, '')) || 0; });
  act(async () => { await run('apiSaveNV', S.nvData.ky, o, isNew); invalidateNVCache(); closeModal(); toast('Đã lưu nhân viên ' + o.maNV, 'ok'); loadNV(); });
}
async function nvDel(maNV) {
  const where = S.nvData.ky ? 'khỏi kỳ ' + fmtM(S.nvData.ky) : 'khỏi hồ sơ gốc';
  if (!(await appConfirm(`Xóa NV ${maNV} ${where}?\n\nLưu ý: NV nghỉ việc nên nhập "Tháng dừng đóng" thay vì xóa, để báo cáo biến động ghi nhận giảm.`))) return;
  act(async () => { await run('apiDeleteNV', S.nvData.ky, maNV); invalidateNVCache(); toast('Đã xóa.', 'ok'); loadNV(); });
}

// =====================================================================
// TRUY THU / THOÁI THU
// =====================================================================
async function vTruyThu() {
  if (!S.kys.length) { V().innerHTML = '<h2>Truy thu – Thoái thu</h2><div class="alert info">Chưa có kỳ BHXH nào.</div>'; return; }
  if (!S.ttKy) S.ttKy = latestOpenKy();
  V().innerHTML = `<h2>Truy thu – Thoái thu</h2>
    <div class="card no-print"><div class="row"><select onchange="S.ttKy=this.value;loadTT()">${kyOpts(S.ttKy)}</select>
    <span class="spacer"></span><span id="ttAdd"></span></div>
    <div class="small muted" style="margin-top:8px">Dùng cho phát sinh của các tháng đã qua (đã chốt): truy đóng, điều chỉnh lương hồi tố, thoái thu.
    Số tiền = Σ theo từng tháng [tiền tính theo lương mới − tiền tính theo lương cũ], áp dụng tỉ lệ & mức trần của chính tháng đó.
    Truy đóng cho tháng chưa đóng: để Lương cũ = 0. Kết quả tách riêng <b>BHXH NLĐ</b> (không gồm đoàn phí), <b>BHXH DN</b> (không gồm kinh phí CĐ),
    <b>Đoàn phí Công đoàn</b> và <b>Kinh phí Công đoàn</b> (2 khoản CĐ được tách tiếp thành Giữ lại cơ sở / Nộp Công đoàn Việt Nam theo đúng tỉ lệ có hiệu lực từng tháng) vì các khoản này hạch toán chi trả khác nhau.</div></div>
    <div id="ttTbl" class="card muted">Đang tải…</div>`;
  loadTT();
}
async function loadTT() {
  try {
    await swrFetch('tt:' + S.ttKy, ['apiTruyThu', S.ttKy], (d) => { S.ttData = d; renderTT(); },
      () => { $('ttTbl').className = 'card muted'; $('ttTbl').innerHTML = 'Đang tải…'; });
  } catch (e) { $('ttTbl').innerHTML = ''; }
}
function renderTT() {
  const d = S.ttData;
  $('ttAdd').innerHTML = d.editable ? '<button class="btn pri" onclick="ttForm(null)">＋ Thêm dòng</button>' : kyBadge(d.trangThai);
  const sum = (f) => d.rows.reduce((s, r) => s + (Number(f(r)) || 0), 0);
  let h = `<div class="tbl-wrap"><table><thead><tr><th>Loại</th><th>Mã NV</th><th>Họ và tên</th><th>Từ – Đến</th><th class="num">Số tháng</th>
    <th class="num">Lương cũ</th><th class="num">Lương mới</th><th class="num tot">Chênh lệch</th><th>Mã PL</th>
    <th class="num">BHXH NLĐ</th><th class="num">BHXH DN</th>
    <th class="num">Đoàn phí – Giữ lại</th><th class="num">Đoàn phí – Nộp CĐVN</th>
    <th class="num">Kinh phí – Giữ lại</th><th class="num">Kinh phí – Nộp CĐVN</th>
    <th class="num tot">Tổng NLĐ</th><th class="num tot">Tổng DN</th>
    <th>Chi tiết</th><th>Ghi chú</th><th></th></tr></thead><tbody>`;
  if (!d.rows.length) h += '<tr><td colspan="19" class="muted">Chưa có dòng truy thu/thoái thu trong kỳ này.</td></tr>';
  d.rows.forEach((r) => {
    const tt = r.tienNLD + r.tienDN >= 0;
    const chenhLech = (Number(r.luongMoi) || 0) - (Number(r.luongCu) || 0);
    h += `<tr><td><span class="badge ${tt ? 'info' : 'warn'}">${tt ? 'Truy thu' : 'Thoái thu'}</span></td><td>${esc(r.maNV)}</td><td>${esc(r.hoTen)}</td>
      <td>${fmtM(r.tuThang)} – ${fmtM(r.denThang)}</td><td class="num">${r.soThang}</td><td class="num">${fmt(r.luongCu)}</td>
      <td class="num">${fmt(r.luongMoi)}</td><td class="num tot">${fmt(chenhLech)}</td><td>${esc(r.maPL)}</td>
      <td class="num">${fmt(r.bhxhNLD)}</td><td class="num">${fmt(r.bhxhDN)}</td>
      <td class="num">${r.dpcd ? fmt(r.dpcdGiuLai) : ''}</td><td class="num">${r.dpcd ? fmt(r.dpcdNop) : ''}</td>
      <td class="num">${r.kpcd ? fmt(r.kpcdGiuLai) : ''}</td><td class="num">${r.kpcd ? fmt(r.kpcdNop) : ''}</td>
      <td class="num tot"><b>${fmt(r.tienNLD)}</b></td><td class="num tot"><b>${fmt(r.tienDN)}</b></td>
      <td class="small">${esc(r.chiTiet)}</td><td class="small">${esc(r.ghiChu)}</td>
      <td>${d.editable ? `<div class="row"><button class="btn sm" onclick="ttForm('${r.id}')">Sửa</button>
        <button class="btn sm danger" onclick="ttDel('${r.id}')">Xóa</button></div>` : ''}</td></tr>`;
  });
  if (d.rows.length) h += `<tr class="total"><td colspan="6">TỔNG</td><td></td>
    <td class="num tot">${fmt(sum((r) => (Number(r.luongMoi) || 0) - (Number(r.luongCu) || 0)))}</td><td></td>
    <td class="num">${fmt(sum((r) => r.bhxhNLD))}</td><td class="num">${fmt(sum((r) => r.bhxhDN))}</td>
    <td class="num">${fmt(sum((r) => r.dpcdGiuLai))}</td><td class="num">${fmt(sum((r) => r.dpcdNop))}</td>
    <td class="num">${fmt(sum((r) => r.kpcdGiuLai))}</td><td class="num">${fmt(sum((r) => r.kpcdNop))}</td>
    <td class="num">${fmt(sum((r) => r.tienNLD))}</td><td class="num">${fmt(sum((r) => r.tienDN))}</td><td colspan="3"></td></tr>`;
  $('ttTbl').className = 'card';
  $('ttTbl').innerHTML = h + '</tbody></table></div>';
}
function ttForm(id) {
  const d = S.ttData;
  const r = id ? d.rows.find((x) => x.id === id) : {};
  const nvOpts = d.nvs.map((n) => `<option value="${esc(n.maNV)}">${esc(n.maNV)} – ${esc(n.hoTen)}</option>`).join('');
  const body = `<form id="ttF1" onsubmit="return false"><input type="hidden" name="id" value="${esc(r.id || '')}"><div class="form">
    <label class="full"><span class="req">Nhân viên (gõ mã hoặc tên)</span><input name="maNV" list="ttNVs" value="${esc(r.maNV || '')}" onchange="ttPick()" ${id ? 'readonly' : ''}>
      <datalist id="ttNVs">${nvOpts}</datalist></label>
    <label><span class="req">Từ tháng</span><input type="month" name="tuThang" value="${esc(r.tuThang || '')}"></label>
    <label><span class="req">Đến tháng</span><input type="month" name="denThang" value="${esc(r.denThang || '')}"></label>
    <label>Lương đóng cũ (đã đóng)<input type="text" inputmode="numeric" name="luongCu" value="${moneyVal(r.luongCu)}" oninput="onMoneyInput(this)"></label>
    <label>Lương đóng mới (đúng)<input type="text" inputmode="numeric" name="luongMoi" value="${moneyVal(r.luongMoi)}" oninput="onMoneyInput(this)"></label>
    <label>Mã phân loại<select name="maPL">${opt(S.mapl.map((m) => m.ma), r.maPL || '', '— Theo NV —')}</select></label>
    <label>Tham gia công đoàn<select name="congDoan">${opt(['Có', 'Không'], r.congDoan || '', '— Theo NV —')}</select></label>
    <label class="full">Ghi chú / lý do<input name="ghiChu" value="${esc(r.ghiChu || '')}"></label>
  </div></form>`;
  openModal(id ? 'Sửa truy thu/thoái thu' : 'Thêm truy thu/thoái thu – kỳ ' + fmtM(d.ky), body,
    `<button class="btn" onclick="closeModal()">Hủy</button><button class="btn pri" onclick="ttSave()">Lưu & tính</button>`);
}
function ttPick() {
  const f = $('ttF1'), n = S.ttData.nvs.find((x) => x.maNV === f.maNV.value);
  if (!n) return;
  f.maPL.value = n.maPL || ''; f.congDoan.value = n.congDoan || '';
  if (!f.luongMoi.value) f.luongMoi.value = moneyVal(n.luongDong);
}
function ttSave() {
  const o = formData('ttF1');
  ['luongCu', 'luongMoi'].forEach((k) => { o[k] = Number(String(o[k] || '').replace(/[^\d-]/g, '')) || 0; });
  act(async () => {
    const r = await run('apiSaveTruyThu', S.ttData.ky, o);
    invalidateKyCache(S.ttData.ky);
    closeModal();
    toast(`Đã lưu: BHXH NLĐ ${fmt(r.bhxhNLD)}, BHXH DN ${fmt(r.bhxhDN)}, Đoàn phí ${fmt(r.dpcd)}, Kinh phí ${fmt(r.kpcd)}`, 'ok');
    loadTT();
  });
}
async function ttDel(id) {
  if (!(await appConfirm('Xóa dòng truy thu/thoái thu này?'))) return;
  act(async () => { await run('apiDeleteTruyThu', S.ttData.ky, id); invalidateKyCache(S.ttData.ky); toast('Đã xóa.', 'ok'); loadTT(); });
}

// =====================================================================
// BÁO CÁO
// =====================================================================
function vBaoCao() {
  if (!S.rpKy) S.rpKy = latestKy();
  const tab = (k, t) => `<button class="${S.rpTab === k ? 'active' : ''}" onclick="S.rpTab='${k}';vBaoCao()">${t}</button>`;
  V().innerHTML = `<h2>Báo cáo</h2><div class="tabs">${tab('biendong', 'Biến động tăng/giảm')}${tab('chitiet', 'Bảng tính nộp BHXH')}${tab('congdoan', 'Công đoàn')}${tab('chiphi', 'Báo cáo chi phí')}${tab('tonghop', 'Tổng hợp')}${tab('nhansu', 'Theo nhân sự')}</div>
    <div id="rpBar" class="card no-print"></div><div id="rpBody"></div>`;
  if (!S.kys.length) { $('rpBar').innerHTML = 'Chưa có kỳ BHXH nào.'; return; }
  const exp = (loai, p) => `<button class="btn pri" onclick="inBaoCao()" title="In báo cáo đang xem (kèm khối trình ký ở Thiết lập → Trình ký)">🖨 In</button>
    <button class="btn" onclick="xuat('${loai}','${p}','xlsx')">⬇ Excel</button>
    <button class="btn" onclick="xuat('${loai}','${p}','pdf')">⬇ PDF</button>`;
  if (S.rpTab === 'tonghop' || S.rpTab === 'nhansu') {
    if (!S.rpTuKy) S.rpTuKy = S.kys[S.kys.length - 1].ky;
    if (!S.rpDenKy) S.rpDenKy = S.kys[0].ky;
    const showFilter = S.rpTab === 'nhansu';
    $('rpBar').innerHTML = `<div class="row"><label class="small">Từ kỳ
        <input type="month" id="rpTuKy" value="${S.rpTuKy}" onchange="S.rpTuKy=this.value;vBaoCao()"></label>
      <label class="small">Đến kỳ
        <input type="month" id="rpDenKy" value="${S.rpDenKy}" onchange="S.rpDenKy=this.value;vBaoCao()"></label>
      ${showFilter ? `<input id="rpQ" placeholder="Tìm mã NV, họ tên…" style="min-width:220px" oninput="rpRefilter()">
        <select id="rpPL" onchange="rpRefilter()">${opt(S.mapl.map((m) => m.ma), '', 'Tất cả mã PL')}</select>` : ''}
      <span class="spacer"></span>${exp(S.rpTab, S.rpTuKy + '|' + S.rpDenKy)}</div>`;
    ({ tonghop: rpTongHop, nhansu: rpNhanSu }[S.rpTab])();
  } else {
    const showFilter = S.rpTab === 'chitiet' || S.rpTab === 'chiphi' || S.rpTab === 'congdoan';
    $('rpBar').innerHTML = `<div class="row"><select onchange="S.rpKy=this.value;vBaoCao()">${kyOpts(S.rpKy)}</select>
      ${showFilter ? `<input id="rpQ" placeholder="Tìm mã NV, họ tên…" style="min-width:220px" oninput="rpRefilter()">
        <select id="rpPL" onchange="rpRefilter()">${opt(S.mapl.map((m) => m.ma), '', 'Tất cả mã PL')}</select>` : ''}
      ${S.rpTab === 'chitiet' || S.rpTab === 'chiphi' ? '<label class="small"><input type="checkbox" id="rpAll" onchange="rpRefilter()"> Hiện cả NV không đóng</label>' : ''}
      <span class="spacer"></span>${exp(S.rpTab, S.rpKy)}</div>`;
    ({ chitiet: rpChiTiet, chiphi: rpChiPhi, biendong: rpBienDong, congdoan: rpCongDoan }[S.rpTab])();
  }
}
// In báo cáo đang xem: tiêu đề + bảng (đúng bộ lọc trên màn hình) + khối trình ký, khổ A4 ngang
function inBaoCao() {
  const body = $('rpBody');
  if (!body || !body.querySelector('table')) return toast('Chưa có dữ liệu để in.', 'err');
  const ten = { chitiet: esc(td('chitiet.title')), congdoan: esc(td('congdoan.title')), chiphi: esc(td('chiphi.title')),
    biendong: esc(td('biendong.title')), tonghop: esc(td('tonghop.title')), nhansu: esc(td('nhansu.title')) }[S.rpTab] || 'BÁO CÁO';
  const khoang = S.rpTab === 'tonghop' || S.rpTab === 'nhansu'
    ? `Từ kỳ ${fmtM(S.rpTuKy)} đến kỳ ${fmtM(S.rpDenKy)}` : `Kỳ ${fmtM(S.rpKy)}`;
  const clone = body.cloneNode(true);
  clone.querySelectorAll('.no-print, .stats, .alert, button, input, select, svg').forEach((e) => e.remove());
  // Cột "Họ và tên": không xuống dòng (chỉ áp cho dòng dữ liệu có đủ số cột như tiêu đề)
  clone.querySelectorAll('table').forEach((tb) => {
    const ths = Array.from(tb.querySelectorAll('thead tr:first-child th'));
    const idx = ths.findIndex((th) => /^họ (và )?tên$/i.test(th.textContent.trim()));
    if (idx < 0) return;
    ths[idx].classList.add('nowrap');
    tb.querySelectorAll('tbody tr').forEach((tr) => { if (tr.cells.length === ths.length) tr.cells[idx].classList.add('nowrap'); });
  });
  // Bảng cuối cùng: 3 dòng cuối luôn đi cùng khối trình ký (không để chữ ký rớt sang trang mới một mình)
  const tbs = clone.querySelectorAll('table');
  if (tbs.length) tbs[tbs.length - 1].classList.add('keep-end');
  const i = S.info || {};
  let pa = $('printArea');
  if (!pa) { pa = document.createElement('div'); pa.id = 'printArea'; document.body.appendChild(pa); }
  pa.innerHTML = `<div class="pr-cty"><b>${esc(i.tenCty || '')}</b>${i.mst ? '<br>MST: ' + esc(i.mst) : ''}${i.diaChi ? '<br>Địa chỉ: ' + esc(i.diaChi) : ''}</div>
    <h1 class="pr-title">${ten}</h1><div class="pr-sub">${khoang}</div>
    ${clone.innerHTML}${signBlockHtml(S.trinhKy)}
    <div class="pr-foot">In lúc ${esc(new Date().toLocaleString('vi-VN'))} – ${esc(S.user.hoTen || S.user.email)}</div>`;
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); pa.innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 50);
}
/** Khối chữ ký: mỗi người 1 cột – Vai trò, (Ký, ghi rõ họ tên), chỗ ký, Họ tên, Ngày */
function signBlockHtml(list) {
  const l = (list || []).filter((x) => x.vaiTro || x.hoTen);
  if (!l.length) return '';
  return `<div class="sign-block">${l.map((x) => `<div class="sign"><div class="sg-vt">${esc(x.vaiTro)}</div>
    <div class="sg-hd">(Ký, ghi rõ họ tên)</div><div class="sg-space"></div>
    <div class="sg-ten">${esc(x.hoTen) || '&nbsp;'}</div><div class="sg-ngay">Ngày: ....../......./..........</div></div>`).join('')}</div>`;
}
function rpRefilter() {
  if (S.rpTab === 'chitiet') renderChiTiet();
  else if (S.rpTab === 'chiphi') renderChiPhi();
  else if (S.rpTab === 'congdoan') renderCongDoan();
  else if (S.rpTab === 'nhansu') renderNhanSu();
  else if (S.rpTab === 'tonghop') renderTongHop();
}
async function rpCongDoan() {
  try {
    await swrFetch('cd:' + S.rpKy, ['apiCongDoanChiTiet', S.rpKy], (d) => { S.rpCD = d; renderCongDoan(); },
      () => { $('rpBody').innerHTML = '<div class="card muted">Đang tải…</div>'; });
  } catch (e) { $('rpBody').innerHTML = ''; }
}
function renderCongDoan() {
  const d = S.rpCD; if (!d) return;
  if (!d.coCauHinh) {
    $('rpBody').innerHTML = `<div class="alert warn">Chưa có khoản trích đóng nào được đánh dấu <b>"Thuộc quỹ Công đoàn"</b>.
      Vào <b>Thiết lập → Khoản trích đóng</b>, sửa khoản đoàn phí (NLĐ) và kinh phí công đoàn (DN), chọn "Thuộc quỹ Công đoàn = Có".</div>`;
    return;
  }
  if (!d.coTyLe) {
    $('rpBody').innerHTML = `<div class="alert warn">Chưa thiết lập tỉ lệ giữ lại Công đoàn cơ sở. Vào <b>Thiết lập → Tỉ lệ Công đoàn</b> để thêm.</div>`;
    return;
  }
  if (!d.rows.length) {
    $('rpBody').innerHTML = `<div class="alert warn">Kỳ ${fmtM(d.ky)} chưa được tính (hoặc bạn chưa được giao hồ sơ nào). Vào <b>Kỳ BHXH</b> bấm <b>Tính</b>.</div>`;
    return;
  }
  const q = ($('rpQ') ? $('rpQ').value : '').toLowerCase().trim();
  const pl = $('rpPL') ? $('rpPL').value : '';
  const zfCols = [
    { key: 'luongDong', label: 'Lương đóng', get: (r) => r.luongDong },
    { key: 'cdNLD', label: 'Đoàn phí NLĐ', get: (r) => r.cdNLD },
    { key: 'cdDN', label: 'Kinh phí DN', get: (r) => r.cdDN },
    { key: 'tongGiuLai', label: 'Tổng giữ lại', get: (r) => r.giuLaiNLD + r.giuLaiDN },
    { key: 'tongNop', label: 'Tổng nộp CĐVN', get: (r) => r.nopNLD + r.nopDN }
  ];
  let rows = d.rows.filter((r) => (!q || [r.maNV, r.hoTen, r.maBHXH].join(' ').toLowerCase().includes(q)) && (!pl || r.maPL === pl))
    .sort((a, b) => a.phongBan.localeCompare(b.phongBan, 'vi') || rpSortCmp_(d.ky)(a, b));
  rows = zfApply('congdoan', rows, zfCols);
  const sum = (arr, f) => arr.reduce((s, r) => s + (Number(f(r)) || 0), 0);
  let h = `<div class="alert info">Tỉ lệ giữ lại cơ sở dùng cho kỳ ${fmtM(d.ky)}: Đoàn phí NLĐ <b>${fmtPct(d.tyLeNLD)}%</b>, Kinh phí công đoàn DN <b>${fmtPct(d.tyLeDN)}%</b>.
    Đổi ở <b>Thiết lập → Tỉ lệ Công đoàn</b>.</div>
    <div class="stats">
    <div class="stat"><div class="lbl">NV hiển thị</div><div class="val">${rows.length}<span class="muted small"> / ${d.rows.length}</span></div></div>
    <div class="stat"><div class="lbl">Đoàn phí NLĐ (thu)</div><div class="val">${fmt(sum(d.rows, (r) => r.cdNLD))}</div></div>
    <div class="stat"><div class="lbl">Kinh phí công đoàn DN (thu)</div><div class="val">${fmt(sum(d.rows, (r) => r.cdDN))}</div></div>
    <div class="stat"><div class="lbl">Giữ lại cơ sở</div><div class="val">${fmt(sum(d.rows, (r) => r.giuLaiNLD + r.giuLaiDN))}</div></div>
    <div class="stat"><div class="lbl">Nộp Công đoàn Việt Nam</div><div class="val">${fmt(sum(d.rows, (r) => r.nopNLD + r.nopDN))}</div></div>
    </div>`;
  h += zfBar('congdoan', zfCols);
  const totalCols = 14;
  const head = `<tr><th>STT</th><th>Mã NV</th><th>Họ và tên</th><th>Mã số BHXH</th><th>Mã PL</th><th class="num">Lương đóng</th>
    <th class="num">Đoàn phí NLĐ</th><th class="num">Giữ lại (NLĐ)</th><th class="num">Nộp CĐVN (NLĐ)</th>
    <th class="num">Kinh phí DN</th><th class="num">Giữ lại (DN)</th><th class="num">Nộp CĐVN (DN)</th>
    <th class="num tot">Tổng giữ lại</th><th class="num tot">Tổng nộp CĐVN</th></tr>`;
  const cellsRow = (r) => `<td class="num">${fmt(r.luongDong)}</td>
    <td class="num">${r.cdNLD ? fmt(r.cdNLD) : ''}</td><td class="num">${r.cdNLD ? fmt(r.giuLaiNLD) : ''}</td><td class="num">${r.cdNLD ? fmt(r.nopNLD) : ''}</td>
    <td class="num">${r.cdDN ? fmt(r.cdDN) : ''}</td><td class="num">${r.cdDN ? fmt(r.giuLaiDN) : ''}</td><td class="num">${r.cdDN ? fmt(r.nopDN) : ''}</td>
    <td class="num tot">${fmt(r.giuLaiNLD + r.giuLaiDN)}</td><td class="num tot"><b>${fmt(r.nopNLD + r.nopDN)}</b></td>`;
  const cellsSum = (arr) => `<td class="num">${fmt(sum(arr, (r) => r.luongDong))}</td>
    <td class="num">${fmt(sum(arr, (r) => r.cdNLD))}</td><td class="num">${fmt(sum(arr, (r) => r.giuLaiNLD))}</td><td class="num">${fmt(sum(arr, (r) => r.nopNLD))}</td>
    <td class="num">${fmt(sum(arr, (r) => r.cdDN))}</td><td class="num">${fmt(sum(arr, (r) => r.giuLaiDN))}</td><td class="num">${fmt(sum(arr, (r) => r.nopDN))}</td>
    <td class="num tot">${fmt(sum(arr, (r) => r.giuLaiNLD + r.giuLaiDN))}</td><td class="num tot">${fmt(sum(arr, (r) => r.nopNLD + r.nopDN))}</td>`;
  let body = '', stt = 0;
  const groups = {};
  rows.forEach((r) => { (groups[r.phongBan || '(Chưa có phòng ban)'] = groups[r.phongBan || '(Chưa có phòng ban)'] || []).push(r); });
  Object.keys(groups).forEach((g) => {
    body += `<tr class="group"><td colspan="${totalCols}">${esc(g)} (${groups[g].length})</td></tr>`;
    groups[g].forEach((r) => {
      stt++;
      body += `<tr><td>${stt}</td><td>${esc(r.maNV)}</td><td>${esc(r.hoTen)}</td><td>${esc(r.maBHXH)}</td><td>${esc(r.maPL)}</td>${cellsRow(r)}</tr>`;
    });
    body += `<tr class="sub"><td colspan="5">Cộng ${esc(g)}</td>${cellsSum(groups[g])}</tr>`;
  });
  body += `<tr class="total"><td colspan="5">TỔNG CỘNG</td>${cellsSum(rows)}</tr>`;
  if (d.truyThu && d.truyThu.length) {
    const sumTT = (f) => d.truyThu.reduce((s, t) => s + (Number(f(t)) || 0), 0);
    const ttGiuLaiNLD = sumTT((t) => t.dpcdGiuLai), ttNopNLD = sumTT((t) => t.dpcdNop);
    const ttGiuLaiDN = sumTT((t) => t.kpcdGiuLai), ttNopDN = sumTT((t) => t.kpcdNop);
    const baseCdNLD = sum(rows, (r) => r.cdNLD), baseGiuLaiNLD = sum(rows, (r) => r.giuLaiNLD), baseNopNLD = sum(rows, (r) => r.nopNLD);
    const baseCdDN = sum(rows, (r) => r.cdDN), baseGiuLaiDN = sum(rows, (r) => r.giuLaiDN), baseNopDN = sum(rows, (r) => r.nopDN);
    body += `<tr class="sub"><td colspan="5">Truy thu / Thoái thu</td>
      <td class="num"></td>
      <td class="num">${fmt(sumTT((t) => t.dpcd))}</td><td class="num">${fmt(ttGiuLaiNLD)}</td><td class="num">${fmt(ttNopNLD)}</td>
      <td class="num">${fmt(sumTT((t) => t.kpcd))}</td><td class="num">${fmt(ttGiuLaiDN)}</td><td class="num">${fmt(ttNopDN)}</td>
      <td class="num">${fmt(ttGiuLaiNLD + ttGiuLaiDN)}</td><td class="num">${fmt(ttNopNLD + ttNopDN)}</td></tr>`;
    body += `<tr class="total"><td colspan="5">TỔNG CỘNG SAU TRUY THU</td>
      <td class="num">${fmt(sum(rows, (r) => r.luongDong))}</td>
      <td class="num">${fmt(baseCdNLD + sumTT((t) => t.dpcd))}</td><td class="num">${fmt(baseGiuLaiNLD + ttGiuLaiNLD)}</td><td class="num">${fmt(baseNopNLD + ttNopNLD)}</td>
      <td class="num">${fmt(baseCdDN + sumTT((t) => t.kpcd))}</td><td class="num">${fmt(baseGiuLaiDN + ttGiuLaiDN)}</td><td class="num">${fmt(baseNopDN + ttNopDN)}</td>
      <td class="num">${fmt(baseGiuLaiNLD + ttGiuLaiNLD + baseGiuLaiDN + ttGiuLaiDN)}</td>
      <td class="num"><b>${fmt(baseNopNLD + ttNopNLD + baseNopDN + ttNopDN)}</b></td></tr>`;
  }
  h += `<div class="card"><h3>${esc(td('congdoan.bang'))} <span class="muted small">(${rows.length} người)</span></h3><div class="tbl-wrap"><table><thead>${head}</thead><tbody>${body}</tbody></table></div></div>`;
  if (d.truyThu && d.truyThu.length) {
    const sumTT = (f) => d.truyThu.reduce((s, t) => s + (Number(f(t)) || 0), 0);
    h += `<div class="card"><h3>${esc(td('congdoan.tt'))}</h3><div class="tbl-wrap"><table><thead><tr><th>Mã NV</th><th>Họ và tên</th>
      <th>Từ – Đến</th><th class="num">Lương cũ</th><th class="num">Lương mới</th>
      <th class="num">Đoàn phí – giữ lại (NLĐ)</th><th class="num">Đoàn phí – nộp CĐVN (NLĐ)</th>
      <th class="num">Kinh phí – giữ lại (DN)</th><th class="num">Kinh phí – nộp CĐVN (DN)</th><th>Chi tiết</th></tr></thead><tbody>
      ${d.truyThu.map((t) => `<tr><td>${esc(t.maNV)}</td><td>${esc(t.hoTen)}</td><td>${fmtM(t.tuThang)} – ${fmtM(t.denThang)}</td>
        <td class="num">${fmt(t.luongCu)}</td><td class="num">${fmt(t.luongMoi)}</td>
        <td class="num">${fmt(t.dpcdGiuLai)}</td><td class="num">${fmt(t.dpcdNop)}</td>
        <td class="num">${fmt(t.kpcdGiuLai)}</td><td class="num">${fmt(t.kpcdNop)}</td><td class="small">${esc(t.chiTiet)}</td></tr>`).join('')}
      <tr class="total"><td colspan="5">TỔNG</td>
        <td class="num">${fmt(sumTT((t) => t.dpcdGiuLai))}</td><td class="num">${fmt(sumTT((t) => t.dpcdNop))}</td>
        <td class="num">${fmt(sumTT((t) => t.kpcdGiuLai))}</td><td class="num">${fmt(sumTT((t) => t.kpcdNop))}</td><td></td></tr></tbody></table></div></div>`;
  }
  $('rpBody').innerHTML = h;
}
async function rpChiTiet() {
  try {
    await swrFetch('baocaochi:' + S.rpKy, ['apiBaoCaoChiTiet', S.rpKy], (d) => { S.rpData = d; renderChiTiet(); },
      () => { $('rpBody').innerHTML = '<div class="card muted">Đang tải…</div>'; });
  } catch (e) { $('rpBody').innerHTML = ''; }
}
function renderChiTiet() {
  const d = S.rpData; if (!d) return;
  if (!d.rows.length) {
    $('rpBody').innerHTML = `<div class="alert warn">Kỳ ${fmtM(d.ky)} chưa được tính (hoặc bạn chưa được giao hồ sơ nào). Vào <b>Kỳ BHXH</b> bấm <b>Tính</b>.</div>`;
    return;
  }
  const all = $('rpAll') && $('rpAll').checked;
  const q = ($('rpQ') ? $('rpQ').value : '').toLowerCase().trim();
  const pl = $('rpPL') ? $('rpPL').value : '';
  const zfCols = [
    { key: 'luongDong', label: 'Lương đóng', get: (r) => r.luongDong },
    { key: 'tongNLDChinh', label: 'Tổng BHXH NLĐ', get: (r) => r.tongNLDChinh },
    { key: 'tongDNChinh', label: 'Tổng BHXH DN', get: (r) => r.tongDNChinh },
    { key: 'tongNopBHXH', label: 'Tổng nộp BHXH', get: (r) => r.tongNopBHXH }
  ];
  let rows = d.rows.filter((r) => (all || r.dong === 'Có')
    && (!q || [r.maNV, r.hoTen, r.maBHXH].join(' ').toLowerCase().includes(q))
    && (!pl || r.maPL === pl))
    .sort((a, b) => a.phongBan.localeCompare(b.phongBan, 'vi') || rpSortCmp_(d.ky)(a, b));
  rows = zfApply('chitiet', rows, zfCols);
  const codesNLD = d.codes.filter((c) => c.doiTuong !== 'DN');
  const codesDN = d.codes.filter((c) => c.doiTuong === 'DN');
  const codesCD = d.codesCD;
  const dong = d.rows.filter((r) => r.dong === 'Có');
  const sum = (arr, f) => arr.reduce((s, r) => s + (Number(f(r)) || 0), 0);
  const ttN = sum(d.truyThu, (r) => r.bhxhNLD), ttD = sum(d.truyThu, (r) => r.bhxhDN);
  const tNop = sum(dong, (r) => r.tongNopBHXH);
  let h = `<div class="stats">
    <div class="stat"><div class="lbl">Kỳ</div><div class="val">${fmtM(d.ky)}</div><div>${kyBadge(d.kyInfo.trangThai)}</div></div>
    <div class="stat"><div class="lbl">NV hiển thị</div><div class="val">${rows.filter((r) => r.dong === 'Có').length}<span class="muted small"> / ${dong.length}</span></div></div>
    <div class="stat"><div class="lbl">Quỹ lương đóng</div><div class="val">${fmt(sum(dong, (r) => r.luongDong))}</div></div>
    <div class="stat"><div class="lbl">BHXH NLĐ (không gồm ĐP)</div><div class="val">${fmt(sum(dong, (r) => r.tongNLDChinh))}</div></div>
    <div class="stat"><div class="lbl">BHXH DN (không gồm KPCĐ)</div><div class="val">${fmt(sum(dong, (r) => r.tongDNChinh))}</div></div>
    <div class="stat"><div class="lbl">Đoàn phí + Kinh phí Công đoàn</div><div class="val">${fmt(sum(dong, (r) => r.cdNLD + r.cdDN))}</div></div>
    <div class="stat"><div class="lbl">Truy thu BHXH (NLĐ + DN)</div><div class="val">${fmt(ttN + ttD)}</div></div>
    <div class="stat"><div class="lbl">Tổng nộp cơ quan BHXH</div><div class="val">${fmt(tNop + ttN + ttD)}</div></div></div>`;
  const cb = d.rows.filter((r) => r.canhBao).length;
  if (cb) h += `<div class="alert warn">${cb} NV có cảnh báo (xem cột Cảnh báo${all ? '' : '; tick "Hiện cả NV không đóng" để thấy NV không đóng'}).</div>`;
  h += zfBar('chitiet', zfCols);
  const totalCols = 10 + codesNLD.length + codesDN.length + codesCD.length;
  const head = `<tr><th>STT</th><th>Mã NV</th><th>Họ và tên</th><th>Chức danh</th><th>Mã PL</th><th class="num">Lương đóng</th>
    ${codesNLD.map((c) => `<th class="num" title="${esc(c.ten)}">${esc(c.ma)}</th>`).join('')}
    <th class="num tot">Tổng BHXH NLĐ</th>
    ${codesDN.map((c) => `<th class="num" title="${esc(c.ten)}">${esc(c.ma)}</th>`).join('')}
    <th class="num tot">Tổng BHXH DN</th><th class="num tot">Tổng nộp BHXH</th>
    ${codesCD.map((c) => `<th class="num" title="${esc(c.ten)}">${esc(c.ma)}<br><span class="muted small">Công đoàn</span></th>`).join('')}
    <th>Cảnh báo</th></tr>`;
  const cellsRow = (r) => `<td class="num">${fmt(r.luongDong)}</td>
    ${codesNLD.map((c) => `<td class="num">${r.items[c.ma] ? fmt(r.items[c.ma]) : ''}</td>`).join('')}
    <td class="num tot">${fmt(r.tongNLDChinh)}</td>
    ${codesDN.map((c) => `<td class="num">${r.items[c.ma] ? fmt(r.items[c.ma]) : ''}</td>`).join('')}
    <td class="num tot">${fmt(r.tongDNChinh)}</td><td class="num tot"><b>${fmt(r.tongNopBHXH)}</b></td>
    ${codesCD.map((c) => `<td class="num">${r.items[c.ma] ? fmt(r.items[c.ma]) : ''}</td>`).join('')}`;
  const cellsSum = (arr) => `<td class="num">${fmt(sum(arr.filter((r) => r.dong === 'Có'), (r) => r.luongDong))}</td>
    ${codesNLD.map((c) => `<td class="num">${fmt(sum(arr, (r) => r.items[c.ma]))}</td>`).join('')}
    <td class="num tot">${fmt(sum(arr, (r) => r.tongNLDChinh))}</td>
    ${codesDN.map((c) => `<td class="num">${fmt(sum(arr, (r) => r.items[c.ma]))}</td>`).join('')}
    <td class="num tot">${fmt(sum(arr, (r) => r.tongDNChinh))}</td><td class="num tot">${fmt(sum(arr, (r) => r.tongNopBHXH))}</td>
    ${codesCD.map((c) => `<td class="num">${fmt(sum(arr, (r) => r.items[c.ma]))}</td>`).join('')}`;
  let body = '', stt = 0;
  const groups = {};
  rows.forEach((r) => { (groups[r.phongBan || '(Chưa có phòng ban)'] = groups[r.phongBan || '(Chưa có phòng ban)'] || []).push(r); });
  Object.keys(groups).forEach((g) => {
    body += `<tr class="group"><td colspan="${totalCols}">${esc(g)} (${groups[g].length})</td></tr>`;
    groups[g].forEach((r) => {
      stt++;
      body += `<tr class="${r.dong === 'Có' ? '' : 'off'}"><td>${stt}</td><td>${esc(r.maNV)}</td><td>${esc(r.hoTen)}</td><td>${esc(r.chucDanh)}</td>
        <td>${esc(r.maPL)}</td>${cellsRow(r)}<td class="warn-txt">${esc(r.canhBao)}</td></tr>`;
    });
    body += `<tr class="sub"><td colspan="5">Cộng ${esc(g)}</td>${cellsSum(groups[g])}<td></td></tr>`;
  });
  body += `<tr class="total"><td colspan="5">TỔNG CỘNG</td>${cellsSum(rows)}<td></td></tr>`;
  // Truy thu / Thoái thu trong kỳ (cùng bộ lọc tìm kiếm, mã PL) + Tổng cộng sau truy thu
  const ttF = d.truyThu.filter((t) => (!q || [t.maNV, t.hoTen].join(' ').toLowerCase().includes(q)) && (!pl || t.maPL === pl));
  if (ttF.length) {
    const vRows = (arr) => { const a = arr.filter((r) => r.dong === 'Có'); return [sum(a, (r) => r.luongDong)]
      .concat(codesNLD.map((c) => sum(arr, (r) => r.items[c.ma])), [sum(arr, (r) => r.tongNLDChinh)],
        codesDN.map((c) => sum(arr, (r) => r.items[c.ma])), [sum(arr, (r) => r.tongDNChinh), sum(arr, (r) => r.tongNopBHXH)],
        codesCD.map((c) => sum(arr, (r) => r.items[c.ma]))); };
    const tN = sum(ttF, (t) => t.bhxhNLD), tD = sum(ttF, (t) => t.bhxhDN);
    const it = (c) => sum(ttF, (t) => (t.items || {})[c.ma]);
    const vTT = [null].concat(codesNLD.map(it), [tN], codesDN.map(it), [tD, tN + tD], codesCD.map(it));
    const vSau = vRows(rows).map((v, i) => v + (vTT[i] || 0));
    const totIdx = new Set([1 + codesNLD.length, 2 + codesNLD.length + codesDN.length, 3 + codesNLD.length + codesDN.length]);
    const cells = (v) => v.map((x, i) => `<td class="num${totIdx.has(i) ? ' tot' : ''}">${x === null ? '' : fmt(x)}</td>`).join('');
    body += `<tr class="tt-row"><td colspan="5">Truy thu / Thoái thu (${ttF.length} dòng – chi tiết ở bảng dưới)</td>${cells(vTT)}<td></td></tr>`;
    body += `<tr class="total"><td colspan="5">TỔNG CỘNG SAU TRUY THU</td>${cells(vSau)}<td></td></tr>`;
  }
  h += `<div class="card"><h3>${esc(td('chitiet.bang'))} <span class="muted small">(${rows.filter((r) => r.dong === 'Có').length} người)</span></h3><div class="tbl-wrap"><table><thead>${head}</thead><tbody>${body}</tbody></table></div></div>`;
  if (d.truyThu.length) {
    const sumTT = (f) => d.truyThu.reduce((s, t) => s + (Number(f(t)) || 0), 0);
    h += `<div class="card"><h3>${esc(td('chitiet.tt'))} <span class="muted small">(nộp cơ quan BHXH – không gồm Công đoàn, xem ở Báo cáo Công đoàn)</span></h3><div class="tbl-wrap"><table><thead><tr><th>Mã NV</th><th>Họ và tên</th>
      <th>Từ – Đến</th><th class="num">Lương cũ</th><th class="num">Lương mới</th>
      <th class="num">BHXH NLĐ</th><th class="num">BHXH DN</th><th>Chi tiết</th></tr></thead><tbody>
      ${d.truyThu.map((t) => `<tr><td>${esc(t.maNV)}</td><td>${esc(t.hoTen)}</td><td>${fmtM(t.tuThang)} – ${fmtM(t.denThang)}</td>
        <td class="num">${fmt(t.luongCu)}</td><td class="num">${fmt(t.luongMoi)}</td>
        <td class="num"><b>${fmt(t.bhxhNLD)}</b></td><td class="num"><b>${fmt(t.bhxhDN)}</b></td><td class="small">${esc(t.chiTiet)}</td></tr>`).join('')}
      <tr class="total"><td colspan="5">TỔNG</td>
        <td class="num">${fmt(ttN)}</td><td class="num">${fmt(ttD)}</td><td></td></tr></tbody></table></div></div>`;
  }
  $('rpBody').innerHTML = h;
}
async function rpChiPhi() {
  try {
    await swrFetch('baocaochi:' + S.rpKy, ['apiBaoCaoChiTiet', S.rpKy], (d) => { S.rpData = d; renderChiPhi(); },
      () => { $('rpBody').innerHTML = '<div class="card muted">Đang tải…</div>'; });
  } catch (e) { $('rpBody').innerHTML = ''; }
}
function renderChiPhi() {
  const d = S.rpData; if (!d) return;
  if (!d.rows.length) {
    $('rpBody').innerHTML = `<div class="alert warn">Kỳ ${fmtM(d.ky)} chưa được tính (hoặc bạn chưa được giao hồ sơ nào). Vào <b>Kỳ BHXH</b> bấm <b>Tính</b>.</div>`;
    return;
  }
  const all = $('rpAll') && $('rpAll').checked;
  const q = ($('rpQ') ? $('rpQ').value : '').toLowerCase().trim();
  const pl = $('rpPL') ? $('rpPL').value : '';
  const zfCols = [
    { key: 'luongDong', label: 'Lương đóng', get: (r) => r.luongDong },
    { key: 'tongNLDChinh', label: 'Tổng BHXH NLĐ', get: (r) => r.tongNLDChinh },
    { key: 'tongDNChinh', label: 'Tổng BHXH DN', get: (r) => r.tongDNChinh },
    { key: 'tongNopBHXH', label: 'Tổng nộp BHXH', get: (r) => r.tongNopBHXH },
    { key: 'cdNLD', label: 'DPCD_NLD', get: (r) => r.cdNLD },
    { key: 'cdDN', label: 'KPCD_DN', get: (r) => r.cdDN },
    { key: 'tongNLD', label: 'Tổng NLĐ', get: (r) => r.tongNLD },
    { key: 'tongDN', label: 'Tổng DN', get: (r) => r.tongDN },
    { key: 'tongCong', label: 'Tổng cộng', get: (r) => r.tongCong }
  ];
  let rows = d.rows.filter((r) => (all || r.dong === 'Có')
    && (!q || [r.maNV, r.hoTen, r.maBHXH].join(' ').toLowerCase().includes(q))
    && (!pl || r.maPL === pl))
    .sort((a, b) => a.phongBan.localeCompare(b.phongBan, 'vi') || rpSortCmp_(d.ky)(a, b));
  rows = zfApply('chiphi', rows, zfCols);
  const dong = d.rows.filter((r) => r.dong === 'Có');
  const sum = (arr, f) => arr.reduce((s, r) => s + (Number(f(r)) || 0), 0);
  let h = `<div class="stats">
    <div class="stat"><div class="lbl">Kỳ</div><div class="val">${fmtM(d.ky)}</div><div>${kyBadge(d.kyInfo.trangThai)}</div></div>
    <div class="stat"><div class="lbl">NV hiển thị</div><div class="val">${rows.filter((r) => r.dong === 'Có').length}<span class="muted small"> / ${dong.length}</span></div></div>
    <div class="stat"><div class="lbl">Tổng BHXH NLĐ</div><div class="val">${fmt(sum(dong, (r) => r.tongNLDChinh))}</div></div>
    <div class="stat"><div class="lbl">Tổng BHXH DN</div><div class="val">${fmt(sum(dong, (r) => r.tongDNChinh))}</div></div>
    <div class="stat"><div class="lbl">Tổng nộp BHXH</div><div class="val">${fmt(sum(dong, (r) => r.tongNopBHXH))}</div></div>
    <div class="stat"><div class="lbl">Tổng cộng</div><div class="val">${fmt(sum(dong, (r) => r.tongCong))}</div></div></div>`;
  h += zfBar('chiphi', zfCols);
  const totalCols = 14;
  const head = `<tr><th>STT</th><th>Mã NV</th><th>Họ và tên</th><th>Chức danh</th><th>Mã PL</th><th class="num">Lương đóng</th>
    <th class="num tot">Tổng BHXH NLĐ</th><th class="num tot">Tổng BHXH DN</th><th class="num tot">Tổng nộp BHXH</th>
    <th class="num">DPCD_NLD</th><th class="num">KPCD_DN</th><th class="num tot">Tổng NLĐ</th><th class="num tot">Tổng DN</th><th class="num tot">Tổng cộng</th></tr>`;
  const cellsRow = (r) => `<td class="num">${fmt(r.luongDong)}</td>
    <td class="num tot">${fmt(r.tongNLDChinh)}</td><td class="num tot">${fmt(r.tongDNChinh)}</td><td class="num tot"><b>${fmt(r.tongNopBHXH)}</b></td>
    <td class="num">${fmt(r.cdNLD)}</td><td class="num">${fmt(r.cdDN)}</td>
    <td class="num tot">${fmt(r.tongNLD)}</td><td class="num tot">${fmt(r.tongDN)}</td><td class="num tot"><b>${fmt(r.tongCong)}</b></td>`;
  const cellsSum = (arr) => `<td class="num">${fmt(sum(arr.filter((r) => r.dong === 'Có'), (r) => r.luongDong))}</td>
    <td class="num tot">${fmt(sum(arr, (r) => r.tongNLDChinh))}</td><td class="num tot">${fmt(sum(arr, (r) => r.tongDNChinh))}</td><td class="num tot">${fmt(sum(arr, (r) => r.tongNopBHXH))}</td>
    <td class="num">${fmt(sum(arr, (r) => r.cdNLD))}</td><td class="num">${fmt(sum(arr, (r) => r.cdDN))}</td>
    <td class="num tot">${fmt(sum(arr, (r) => r.tongNLD))}</td><td class="num tot">${fmt(sum(arr, (r) => r.tongDN))}</td><td class="num tot">${fmt(sum(arr, (r) => r.tongCong))}</td>`;
  let body = '', stt = 0;
  const groups = {};
  rows.forEach((r) => { (groups[r.phongBan || '(Chưa có phòng ban)'] = groups[r.phongBan || '(Chưa có phòng ban)'] || []).push(r); });
  Object.keys(groups).forEach((g) => {
    body += `<tr class="group"><td colspan="${totalCols}">${esc(g)} (${groups[g].length})</td></tr>`;
    groups[g].forEach((r) => {
      stt++;
      body += `<tr class="${r.dong === 'Có' ? '' : 'off'}"><td>${stt}</td><td>${esc(r.maNV)}</td><td>${esc(r.hoTen)}</td><td>${esc(r.chucDanh)}</td>
        <td>${esc(r.maPL)}</td>${cellsRow(r)}</tr>`;
    });
    body += `<tr class="sub"><td colspan="5">Cộng ${esc(g)}</td>${cellsSum(groups[g])}</tr>`;
  });
  body += `<tr class="total"><td colspan="5">TỔNG CỘNG</td>${cellsSum(rows)}</tr>`;
  if (d.truyThu.length) {
    const sumTT = (f) => d.truyThu.reduce((s, t) => s + (Number(f(t)) || 0), 0);
    const ttNLD = sumTT((t) => t.bhxhNLD), ttDN = sumTT((t) => t.bhxhDN);
    const ttCdNLD = sumTT((t) => t.dpcd), ttCdDN = sumTT((t) => t.kpcd);
    const ttTongNLD = sumTT((t) => t.tienNLD), ttTongDN = sumTT((t) => t.tienDN);
    body += `<tr class="sub"><td colspan="5">Truy thu / Thoái thu</td>
      <td class="num"></td>
      <td class="num">${fmt(ttNLD)}</td><td class="num">${fmt(ttDN)}</td><td class="num">${fmt(ttNLD + ttDN)}</td>
      <td class="num">${fmt(ttCdNLD)}</td><td class="num">${fmt(ttCdDN)}</td>
      <td class="num">${fmt(ttTongNLD)}</td><td class="num">${fmt(ttTongDN)}</td><td class="num">${fmt(ttTongNLD + ttTongDN)}</td></tr>`;
    const bNLD = sum(rows, (r) => r.tongNLDChinh), bDN = sum(rows, (r) => r.tongDNChinh);
    const bCdNLD = sum(rows, (r) => r.cdNLD), bCdDN = sum(rows, (r) => r.cdDN);
    const bTongNLD = sum(rows, (r) => r.tongNLD), bTongDN = sum(rows, (r) => r.tongDN);
    body += `<tr class="total"><td colspan="5">TỔNG CỘNG SAU TRUY THU</td>
      <td class="num">${fmt(sum(rows.filter((r) => r.dong === 'Có'), (r) => r.luongDong))}</td>
      <td class="num">${fmt(bNLD + ttNLD)}</td><td class="num">${fmt(bDN + ttDN)}</td><td class="num">${fmt(bNLD + ttNLD + bDN + ttDN)}</td>
      <td class="num">${fmt(bCdNLD + ttCdNLD)}</td><td class="num">${fmt(bCdDN + ttCdDN)}</td>
      <td class="num">${fmt(bTongNLD + ttTongNLD)}</td><td class="num">${fmt(bTongDN + ttTongDN)}</td>
      <td class="num"><b>${fmt(bTongNLD + ttTongNLD + bTongDN + ttTongDN)}</b></td></tr>`;
  }
  h += `<div class="card"><h3>${esc(td('chiphi.bang'))} <span class="muted small">(${rows.filter((r) => r.dong === 'Có').length} người)</span></h3><div class="tbl-wrap"><table><thead>${head}</thead><tbody>${body}</tbody></table></div></div>`;
  if (d.truyThu.length) {
    const sumTT = (f) => d.truyThu.reduce((s, t) => s + (Number(f(t)) || 0), 0);
    h += `<div class="card"><h3>${esc(td('chiphi.tt'))} <span class="muted small">(đầy đủ, gồm cả Công đoàn)</span></h3><div class="tbl-wrap"><table><thead><tr><th>Mã NV</th><th>Họ và tên</th>
      <th>Từ – Đến</th><th class="num">Lương cũ</th><th class="num">Lương mới</th>
      <th class="num">BHXH NLĐ</th><th class="num">BHXH DN</th><th class="num">Đoàn phí (giữ lại/nộp)</th><th class="num">Kinh phí (giữ lại/nộp)</th>
      <th class="num tot">Tổng NLĐ</th><th class="num tot">Tổng DN</th><th class="num tot">Tổng cộng</th><th>Chi tiết</th></tr></thead><tbody>
      ${d.truyThu.map((t) => `<tr><td>${esc(t.maNV)}</td><td>${esc(t.hoTen)}</td><td>${fmtM(t.tuThang)} – ${fmtM(t.denThang)}</td>
        <td class="num">${fmt(t.luongCu)}</td><td class="num">${fmt(t.luongMoi)}</td>
        <td class="num">${fmt(t.bhxhNLD)}</td><td class="num">${fmt(t.bhxhDN)}</td>
        <td class="num small">${t.dpcd ? fmt(t.dpcdGiuLai) + ' / ' + fmt(t.dpcdNop) : ''}</td>
        <td class="num small">${t.kpcd ? fmt(t.kpcdGiuLai) + ' / ' + fmt(t.kpcdNop) : ''}</td>
        <td class="num tot">${fmt(t.tienNLD)}</td><td class="num tot">${fmt(t.tienDN)}</td><td class="num tot"><b>${fmt(t.tienNLD + t.tienDN)}</b></td>
        <td class="small">${esc(t.chiTiet)}</td></tr>`).join('')}
      <tr class="total"><td colspan="5">TỔNG</td>
        <td class="num">${fmt(sumTT((t) => t.bhxhNLD))}</td><td class="num">${fmt(sumTT((t) => t.bhxhDN))}</td>
        <td class="num small">${fmt(sumTT((t) => t.dpcdGiuLai))} / ${fmt(sumTT((t) => t.dpcdNop))}</td>
        <td class="num small">${fmt(sumTT((t) => t.kpcdGiuLai))} / ${fmt(sumTT((t) => t.kpcdNop))}</td>
        <td class="num">${fmt(sumTT((t) => t.tienNLD))}</td><td class="num">${fmt(sumTT((t) => t.tienDN))}</td>
        <td class="num">${fmt(sumTT((t) => t.tienNLD) + sumTT((t) => t.tienDN))}</td><td></td></tr></tbody></table></div></div>`;
  }
  $('rpBody').innerHTML = h;
}
async function rpBienDong() {
  try {
    await swrFetch('biendong:' + S.rpKy, ['apiBienDong', S.rpKy], (d) => { S.rpBDData = d; renderBienDong(); },
      () => { $('rpBody').innerHTML = '<div class="card muted">Đang tải…</div>'; });
  } catch (e) { $('rpBody').innerHTML = ''; }
}
function renderBienDong() {
  const d = S.rpBDData; if (!d) return;
  const cnt = {};
  d.rows.forEach((r) => { cnt[r.loai] = (cnt[r.loai] || 0) + 1; });
  const cls = (l) => (l.startsWith('Tăng') || l === 'Truy thu') ? 'open' : (l === 'Giảm' || l === 'Thoái thu') ? 'bad' : 'info';
  const loaiList = Object.keys(cnt);
  const bdLoai = $('rpBdLoai') ? $('rpBdLoai').value : '';
  const rows = d.rows.filter((r) => !bdLoai || r.loai === bdLoai)
    .slice().sort((a, b) => (a.loai + '|' + a.phongBan).localeCompare(b.loai + '|' + b.phongBan, 'vi'));
  let h = d.prev ? `<div class="alert info">So sánh kỳ <b>${fmtM(d.ky)}</b> với kỳ <b>${fmtM(d.prev)}</b>.</div>`
    : '<div class="alert warn">Đây là kỳ đầu tiên – không có kỳ trước để so sánh tăng/giảm.</div>';
  h += `<div class="row" style="margin-bottom:10px">
    <select id="rpBdLoai" onchange="renderBienDong()"><option value="">Tất cả loại biến động</option>
      ${loaiList.map((k) => `<option value="${esc(k)}" ${bdLoai === k ? 'selected' : ''}>${esc(k)} (${cnt[k]})</option>`).join('')}</select>
    <span class="spacer"></span>
    ${loaiList.map((k) => `<span class="badge ${cls(k)}">${esc(k)}: ${cnt[k]}</span>`).join(' ') || '<span class="muted">Không có biến động.</span>'}</div>`;
  h += `<div class="card"><div class="tbl-wrap"><table><thead><tr><th>STT</th><th>Loại biến động</th><th>Mã NV</th><th>Họ và tên</th><th>Mã số BHXH</th>
    <th>Chức danh</th><th>Phòng ban</th><th class="num">Lương cũ</th><th class="num">Lương mới</th><th>Mã PL cũ → mới</th><th>Từ tháng</th><th>Đến tháng</th><th>Ghi chú</th></tr></thead><tbody>
    ${rows.map((r, i) => `<tr><td>${i + 1}</td><td><span class="badge ${cls(r.loai)}">${esc(r.loai)}</span></td><td>${esc(r.maNV)}</td><td>${esc(r.hoTen)}</td>
      <td>${esc(r.maBHXH)}</td><td>${esc(r.chucDanh)}</td><td>${esc(r.phongBan)}</td>
      <td class="num">${r.luongCu === '' ? '' : fmt(r.luongCu)}</td><td class="num">${r.luongMoi === '' ? '' : fmt(r.luongMoi)}</td>
      <td>${esc(r.maPLCu)}${r.maPLCu && r.maPLMoi && r.maPLCu !== r.maPLMoi ? ' → ' + esc(r.maPLMoi) : ''}</td>
      <td>${fmtM(r.tuThang)}</td><td>${fmtM(r.denThang)}</td><td class="small">${esc(r.ghiChu)}</td></tr>`).join('')
      || '<tr><td colspan="13" class="muted">Không có dữ liệu khớp bộ lọc.</td></tr>'}
    </tbody></table></div></div>`;
  $('rpBody').innerHTML = h;
}
async function rpTongHop() {
  const key = 'tonghop:' + S.rpTuKy + '|' + S.rpDenKy;
  try {
    await swrFetch(key, ['apiTongHop', S.rpTuKy, S.rpDenKy], (d) => {
      S.rpTHData = d; S.rpTuKy = d.tuKy; S.rpDenKy = d.denKy;
      const tk = $('rpTuKy'), dk = $('rpDenKy');
      if (tk) tk.value = d.tuKy; if (dk) dk.value = d.denKy;
      renderTongHop();
    }, () => { $('rpBody').innerHTML = '<div class="card muted">Đang tải…</div>'; });
  } catch (e) { $('rpBody').innerHTML = ''; }
}
function renderTongHop() {
  const d = S.rpTHData; if (!d) return;
  const t = d.total;
  const cols = [
    { key: 'quyLuong', label: 'Quỹ lương đóng', get: (x) => x.quyLuong },
    { key: 'tongNLDChinh', label: 'Tổng BHXH NLĐ', get: (x) => x.tongNLDChinh },
    { key: 'tongDNChinh', label: 'Tổng BHXH DN', get: (x) => x.tongDNChinh },
    { key: 'tongNopCoQuanBHXH', label: 'Tổng nộp BHXH', get: (x) => x.tongNopCoQuanBHXH },
    { key: 'cdNLD', label: 'DPCD_NLD', get: (x) => x.cdNLD },
    { key: 'cdDN', label: 'KPCD_DN', get: (x) => x.cdDN },
    { key: 'tongNLD', label: 'Tổng NLĐ', get: (x) => x.tongNLD },
    { key: 'tongDN', label: 'Tổng DN', get: (x) => x.tongDN },
    { key: 'tongCong', label: 'Tổng cộng', get: (x) => x.tongCong },
    { key: 'ttBhxh', label: 'Truy thu BHXH', get: (x) => x.ttBhxh || x.ttBhxhNLD + x.ttBhxhDN },
    { key: 'ttCd', label: 'Truy thu Công đoàn', get: (x) => x.ttCd || x.ttCdNLD + x.ttCdDN }
  ];
  const months = zfApply('tonghop_thang', d.months, cols);
  const phongBan = zfApply('tonghop_pb', d.phongBan, cols);
  let h = `<div class="stats stats-1row">
    <div class="stat"><div class="lbl">Số kỳ</div><div class="val">${d.months.length}</div></div>
    <div class="stat"><div class="lbl">Tổng BHXH NLĐ</div><div class="val">${fmt(t.tongNLDChinh)}</div></div>
    <div class="stat"><div class="lbl">Tổng BHXH DN</div><div class="val">${fmt(t.tongDNChinh)}</div></div>
    <div class="stat"><div class="lbl">Tổng nộp BHXH</div><div class="val">${fmt(t.tongNopBHXH)}</div></div>
    <div class="stat"><div class="lbl">DPCD_NLD</div><div class="val">${fmt(t.cdNLD)}</div></div>
    <div class="stat"><div class="lbl">KPCD_DN</div><div class="val">${fmt(t.cdDN)}</div></div>
    <div class="stat"><div class="lbl">Tổng cộng</div><div class="val">${fmt(t.tongCong)}</div></div>
    <div class="stat"><div class="lbl">Truy thu BHXH</div><div class="val">${fmt(t.ttBhxh)}</div></div>
    <div class="stat"><div class="lbl">Truy thu Công đoàn</div><div class="val">${fmt(t.ttCd)}</div></div>
    <div class="stat"><div class="lbl">Tổng nộp cơ quan BHXH</div><div class="val">${fmt(t.tongNopCoQuanBHXH)}</div></div></div>
    <div class="card"><h3>${esc(td('tonghop.thang'))}</h3>${zfBar('tonghop_thang', cols)}<div class="tbl-wrap"><table><thead><tr><th>Kỳ</th><th>Trạng thái</th><th class="num">NV đóng</th>
    <th class="num">Quỹ lương đóng</th><th class="num tot">Tổng BHXH NLĐ</th><th class="num">Truy thu BHXH NLĐ</th>
    <th class="num tot">Tổng BHXH DN</th><th class="num">Truy thu BHXH DN</th><th class="num tot">Tổng nộp BHXH</th>
    <th class="num">DPCD_NLD</th><th class="num">Truy thu DPCD_NLD</th><th class="num tot">Tổng DPCD_NLD</th>
    <th class="num">KPCD_DN</th><th class="num">Truy thu KPCD_DN</th><th class="num tot">Tổng KPCD_DN</th>
    <th class="num tot">Tổng NLĐ</th><th class="num tot">Tổng DN</th><th class="num tot">Tổng cộng</th></tr></thead><tbody>
    ${months.length ? months.map((m) => `<tr><td><b>${fmtM(m.ky)}</b></td><td>${kyBadge(m.trangThai)} ${m.daTinh ? '' : '<span class="badge warn">Chưa tính</span>'}</td>
      <td class="num">${fmt(m.soDong)}</td><td class="num">${fmt(m.quyLuong)}</td>
      <td class="num tot">${fmt(m.tongNLDChinh)}</td><td class="num">${fmt(m.ttBhxhNLD)}</td>
      <td class="num tot">${fmt(m.tongDNChinh)}</td><td class="num">${fmt(m.ttBhxhDN)}</td><td class="num tot"><b>${fmt(m.tongNopCoQuanBHXH)}</b></td>
      <td class="num">${fmt(m.cdNLD)}</td><td class="num">${fmt(m.ttCdNLD)}</td><td class="num tot">${fmt(m.cdNLD + m.ttCdNLD)}</td>
      <td class="num">${fmt(m.cdDN)}</td><td class="num">${fmt(m.ttCdDN)}</td><td class="num tot">${fmt(m.cdDN + m.ttCdDN)}</td>
      <td class="num tot">${fmt(m.tongNLD)}</td><td class="num tot">${fmt(m.tongDN)}</td><td class="num tot">${fmt(m.tongCong)}</td></tr>`).join('')
      : '<tr><td colspan="18" class="muted">Không có kỳ khớp bộ lọc.</td></tr>'}
    <tr class="total"><td colspan="3">CẢ KỲ</td><td class="num">${fmt(t.quyLuong)}</td>
      <td class="num">${fmt(t.tongNLDChinh)}</td><td class="num">${fmt(t.ttBhxhNLD)}</td>
      <td class="num">${fmt(t.tongDNChinh)}</td><td class="num">${fmt(t.ttBhxhDN)}</td><td class="num"><b>${fmt(t.tongNopCoQuanBHXH)}</b></td>
      <td class="num">${fmt(t.cdNLD)}</td><td class="num">${fmt(t.ttCdNLD)}</td><td class="num">${fmt(t.cdNLD + t.ttCdNLD)}</td>
      <td class="num">${fmt(t.cdDN)}</td><td class="num">${fmt(t.ttCdDN)}</td><td class="num">${fmt(t.cdDN + t.ttCdDN)}</td>
      <td class="num">${fmt(t.tongNLD)}</td><td class="num">${fmt(t.tongDN)}</td><td class="num">${fmt(t.tongCong)}</td></tr>
    </tbody></table></div></div>`;
  if (d.phongBan.length) {
    h += `<div class="card"><h3>${esc(td('tonghop.pb'))} <span class="muted small">(cả khoảng thời gian đã chọn)</span></h3>${zfBar('tonghop_pb', cols)}<div class="tbl-wrap"><table><thead><tr>
      <th>Phòng ban</th><th class="num">Quỹ lương đóng</th><th class="num tot">Tổng BHXH NLĐ</th><th class="num">Truy thu BHXH NLĐ</th>
      <th class="num tot">Tổng BHXH DN</th><th class="num">Truy thu BHXH DN</th><th class="num tot">Tổng nộp BHXH</th>
      <th class="num">DPCD_NLD</th><th class="num">Truy thu DPCD_NLD</th><th class="num tot">Tổng DPCD_NLD</th>
      <th class="num">KPCD_DN</th><th class="num">Truy thu KPCD_DN</th><th class="num tot">Tổng KPCD_DN</th>
      <th class="num tot">Tổng NLĐ</th><th class="num tot">Tổng DN</th><th class="num tot">Tổng cộng</th></tr></thead><tbody>
      ${phongBan.length ? phongBan.map((b) => `<tr><td>${esc(b.phongBan)}</td><td class="num">${fmt(b.quyLuong)}</td>
        <td class="num tot">${fmt(b.tongNLDChinh)}</td><td class="num">${fmt(b.ttBhxhNLD)}</td>
        <td class="num tot">${fmt(b.tongDNChinh)}</td><td class="num">${fmt(b.ttBhxhDN)}</td><td class="num tot"><b>${fmt(b.tongNopCoQuanBHXH)}</b></td>
        <td class="num">${fmt(b.cdNLD)}</td><td class="num">${fmt(b.ttCdNLD)}</td><td class="num tot">${fmt(b.cdNLD + b.ttCdNLD)}</td>
        <td class="num">${fmt(b.cdDN)}</td><td class="num">${fmt(b.ttCdDN)}</td><td class="num tot">${fmt(b.cdDN + b.ttCdDN)}</td>
        <td class="num tot">${fmt(b.tongNLD)}</td><td class="num tot">${fmt(b.tongDN)}</td><td class="num tot">${fmt(b.tongCong)}</td></tr>`).join('')
        : '<tr><td colspan="16" class="muted">Không có phòng ban khớp bộ lọc.</td></tr>'}
      <tr class="total"><td>TỔNG CỘNG</td><td class="num">${fmt(t.quyLuong)}</td>
        <td class="num">${fmt(t.tongNLDChinh)}</td><td class="num">${fmt(t.ttBhxhNLD)}</td>
        <td class="num">${fmt(t.tongDNChinh)}</td><td class="num">${fmt(t.ttBhxhDN)}</td><td class="num"><b>${fmt(t.tongNopCoQuanBHXH)}</b></td>
        <td class="num">${fmt(t.cdNLD)}</td><td class="num">${fmt(t.ttCdNLD)}</td><td class="num">${fmt(t.cdNLD + t.ttCdNLD)}</td>
        <td class="num">${fmt(t.cdDN)}</td><td class="num">${fmt(t.ttCdDN)}</td><td class="num">${fmt(t.cdDN + t.ttCdDN)}</td>
        <td class="num">${fmt(t.tongNLD)}</td><td class="num">${fmt(t.tongDN)}</td><td class="num">${fmt(t.tongCong)}</td></tr>
      </tbody></table></div></div>`;
  }
  if (d.codes.length) {
    h += `<div class="card"><h3>${esc(td('tonghop.khoan'))} <span class="muted small">(không gồm truy thu)</span></h3><div class="tbl-wrap"><table><thead><tr>
      <th>Khoản</th><th>Đối tượng</th>${d.months.map((m) => `<th class="num">${fmtM(m.ky)}</th>`).join('')}<th class="num">Cả kỳ</th></tr></thead><tbody>
      ${d.codes.map((c) => { const v = d.months.map((m) => m.items[c.ma] || 0);
        return `<tr><td><b>${esc(c.ma)}</b><br><span class="small muted">${esc(c.ten)}</span></td><td>${esc(c.doiTuong)}</td>
        ${v.map((x) => `<td class="num">${fmt(x)}</td>`).join('')}<td class="num"><b>${fmt(v.reduce((a, b) => a + b, 0))}</b></td></tr>`; }).join('')}
      </tbody></table></div></div>`;
  }
  $('rpBody').innerHTML = h;
}
async function rpNhanSu() {
  const key = 'nhansu:' + S.rpTuKy + '|' + S.rpDenKy;
  try {
    await swrFetch(key, ['apiLichSuNhanSu', S.rpTuKy, S.rpDenKy], (d) => {
      S.rpNSData = d; S.rpTuKy = d.tuKy; S.rpDenKy = d.denKy;
      const tk = $('rpTuKy'), dk = $('rpDenKy');
      if (tk) tk.value = d.tuKy; if (dk) dk.value = d.denKy;
      renderNhanSu();
    }, () => { $('rpBody').innerHTML = '<div class="card muted">Đang tải…</div>'; });
  } catch (e) { $('rpBody').innerHTML = ''; }
}
function renderNhanSu() {
  const d = S.rpNSData; if (!d) return;
  if (!d.rows.length) {
    $('rpBody').innerHTML = '<div class="alert warn">Không có dữ liệu đã tính trong khoảng thời gian đã chọn.</div>';
    return;
  }
  const q = ($('rpQ') ? $('rpQ').value : '').toLowerCase().trim();
  const pl = $('rpPL') ? $('rpPL').value : '';
  const tnTu = $('rpTnTu') && $('rpTnTu').value !== '' ? Number($('rpTnTu').value) : null;
  const tnDen = $('rpTnDen') && $('rpTnDen').value !== '' ? Number($('rpTnDen').value) : null;
  let rows = d.rows.filter((nv) => (!q || [nv.maNV, nv.hoTen, nv.maBHXH].join(' ').toLowerCase().includes(q))
    && (!pl || nv.periods.some((p) => p.maPL === pl))
    && (tnTu === null || (nv.thamNienNam !== null && nv.thamNienNam >= tnTu))
    && (tnDen === null || (nv.thamNienNam !== null && nv.thamNienNam <= tnDen)));
  let h = `<div class="stats">
    <div class="stat"><div class="lbl">Khoảng thời gian</div><div class="val">${fmtM(d.tuKy)} – ${fmtM(d.denKy)}</div></div>
    <div class="stat"><div class="lbl">Số nhân sự</div><div class="val">${rows.length}<span class="muted small"> / ${d.rows.length}</span></div></div>
    <div class="stat"><div class="lbl">Đang làm việc</div><div class="val">${rows.filter((nv) => nv.dangLam).length}</div></div>
    <div class="stat"><div class="lbl">Đã nghỉ việc / dừng đóng</div><div class="val">${rows.filter((nv) => !nv.dangLam).length}</div></div></div>
    <div class="card no-print"><div class="row"><span class="small muted">Lọc theo thâm niên (năm, có thể để số thập phân, ví dụ 0.5 = 6 tháng):</span>
      <label class="small">Từ <input type="number" step="0.5" id="rpTnTu" style="width:80px" value="${tnTu === null ? '' : tnTu}" oninput="rpRefilter()"></label>
      <label class="small">Đến <input type="number" step="0.5" id="rpTnDen" style="width:80px" value="${tnDen === null ? '' : tnDen}" oninput="rpRefilter()"></label></div></div>`;
  const totalCols = 10;
  const head = `<tr><th>Kỳ</th><th>Chức danh</th><th>Phòng ban</th><th>Mã PL</th><th>Đóng</th><th class="num">Lương đóng</th>
    <th class="num tot">Tổng NLĐ</th><th class="num tot">Tổng DN</th><th class="num tot">Tổng cộng</th><th>Cảnh báo</th></tr>`;
  let body = '';
  rows.forEach((nv) => {
    const tn = nv.thamNien;
    body += `<tr class="group"><td colspan="${totalCols}">${esc(nv.maNV)} – ${esc(nv.hoTen)}
      <span class="muted small">Vào làm ${fmtD(nv.ngayVao)}</span>
      · Thâm niên: <b>${tn ? tn.years + ' năm ' + tn.months + ' tháng ' + tn.days + ' ngày' : 'Chưa rõ ngày vào làm'}</b>
      ${nv.dangLam ? '' : (nv.ngayNghi ? ` <span class="badge bad">Nghỉ việc ${fmtD(nv.ngayNghi)}</span>` : ' <span class="badge bad">Đã dừng đóng</span>')}</td></tr>`;
    nv.periods.forEach((p) => {
      body += `<tr class="${p.dong === 'Có' ? '' : 'off'}"><td>${fmtM(p.ky)}</td><td>${esc(p.chucDanh)}</td><td>${esc(p.phongBan)}</td>
        <td>${esc(p.maPL)}</td><td>${esc(p.dong)}</td>
        <td class="num">${fmt(p.luongDong)}</td><td class="num tot">${fmt(p.tongNLD)}</td><td class="num tot">${fmt(p.tongDN)}</td>
        <td class="num tot"><b>${fmt(p.tongCong)}</b></td><td class="warn-txt">${esc(p.canhBao)}</td></tr>`;
    });
  });
  h += `<div class="card"><div class="tbl-wrap"><table><thead>${head}</thead><tbody>${body}</tbody></table></div></div>`;
  $('rpBody').innerHTML = h;
}

// =====================================================================
// THIẾT LẬP
// =====================================================================
function vThietLap() {
  const tabs = [['info', 'Thông tin chung'], ['pb', 'Phòng ban'], ['khoan', 'Khoản trích đóng'], ['mapl', 'Mã phân loại'], ['tlcd', 'Tỉ lệ Công đoàn']];
  tabs.push(['trinhky', 'Trình ký']);
  tabs.push(['tieude', 'Tiêu đề báo cáo']);
  if (can('yc_gui') || can('yc_duyet')) tabs.push(['ycml', 'Yêu cầu mở khóa']);
  if (isRole('Admin')) tabs.push(['pq', 'Phân quyền']);
  if (!tabs.some((t) => t[0] === S.setTab)) S.setTab = 'info';
  V().innerHTML = `<h2>Thiết lập</h2><div class="tabs">${tabs.map((t) => `<button class="${S.setTab === t[0] ? 'active' : ''}" onclick="S.setTab='${t[0]}';vThietLap()">${t[1]}</button>`).join('')}</div>
    ${can('tl_sua') ? '' : '<div class="alert info">Bạn đang ở chế độ chỉ xem. Cần quyền "Sửa Thiết lập" để thay đổi.</div>'}<div id="setBody"></div>`;
  ({ info: setInfo, pb: setPB, khoan: setKhoan, mapl: setMaPL, tlcd: setTLCD, trinhky: setTrinhKy, tieude: setTieuDe, ycml: setYCML, pq: setPQ }[S.setTab])();
}
async function setYCML() {
  try {
    await swrFetch('ycml', ['apiListYeuCauMoKhoa'], (rows) => { S.ycml = rows; renderYCML(); },
      () => { $('setBody').innerHTML = '<div class="card muted">Đang tải…</div>'; });
  } catch (e) { /* đã báo lỗi qua toast trong run() */ }
}
function renderYCML() {
  const admin = can('yc_duyet');
  const badge = (t) => ({ 'Chờ duyệt': 'warn', 'Đã duyệt': 'open', 'Từ chối': 'bad', 'Đã khóa lại': 'closed' }[t] || 'info');
  $('setBody').innerHTML = `<div class="card"><div class="small muted" style="margin-bottom:10px">
    ${admin ? 'Duyệt hoặc từ chối yêu cầu mở khóa hồ sơ nhân viên đã nghỉ việc do vai trò Nhập liệu gửi lên.'
      : 'Các yêu cầu mở khóa hồ sơ nhân viên nghỉ việc do bạn gửi lên.'}</div>
    <div class="tbl-wrap"><table><thead><tr><th>Mã NV</th><th>Họ và tên</th><th>Lý do</th><th>Người yêu cầu</th><th>Thời gian YC</th>
      <th>Trạng thái</th><th>Người duyệt</th><th>Thời gian duyệt</th><th></th></tr></thead><tbody>
    ${(S.ycml || []).map((r) => `<tr><td>${esc(r.maNV)}</td><td>${esc(r.hoTen)}</td><td class="small" style="white-space:pre-wrap">${esc(r.lyDo)}${r.ghiChu && r.trangThai === 'Từ chối' ? `<div class="warn-txt">Lý do từ chối: ${esc(r.ghiChu)}</div>` : ''}</td>
      <td class="small">${esc(r.nguoiYeuCau)}</td><td class="small">${esc(r.thoiGianYC)}</td>
      <td><span class="badge ${badge(r.trangThai)}">${esc(r.trangThai)}</span></td>
      <td class="small">${esc(r.nguoiDuyet)}</td><td class="small">${esc(r.thoiGianDuyet)}</td>
      <td>${admin && r.trangThai === 'Chờ duyệt' ? `<div class="row"><button class="btn sm ok" onclick="ycDuyet('${r.id}',true)">Duyệt</button>
        <button class="btn sm danger" onclick="ycDuyet('${r.id}',false)">Từ chối</button></div>`
        : admin && r.trangThai === 'Đã duyệt' ? `<button class="btn sm warn" onclick="ycKhoaLai('${esc(r.maNV)}')">Khóa lại</button>` : ''}</td></tr>`)
      .join('') || '<tr><td colspan="9" class="muted">Chưa có yêu cầu nào.</td></tr>'}
    </tbody></table></div></div>`;
}
function ycDuyet(id, duyet) {
  const lam = (lyDo) => act(async () => {
    const r = await run('apiDuyetYeuCauMoKhoa', id, duyet, lyDo || '');
    closeModal(); delete S.cache.ycml; invalidateNVCache();
    toast(duyet ? 'Đã duyệt mở khóa.' : 'Đã từ chối.', 'ok'); emailToast(r && r.email); setYCML();
  });
  if (duyet) return lam('');
  lyDoForm('Từ chối yêu cầu mở khóa', 'Lý do từ chối (gửi kèm email cho người yêu cầu)', '', false, 'Từ chối', 'danger', lam);
}
async function ycKhoaLai(maNV) {
  if (!(await appConfirm('Khóa lại hồ sơ NV ' + maNV + '?'))) return;
  act(async () => {
    const r = await run('apiKhoaLaiNV', maNV);
    delete S.cache.ycml; invalidateNVCache();
    toast('Đã khóa lại.', 'ok'); emailToast(r && r.email); setYCML();
  });
}
function setTLCD() {
  const admin = can('tl_sua');
  const rows = S.tlcd.slice().sort((a, b) => (a.ngayHL || '') < (b.ngayHL || '') ? 1 : -1);
  const end = S.today + '-31';
  const hienTai = rows.find((r) => (r.ngayHL || '') <= end);
  let h = `<div class="card"><div class="row between" style="margin-bottom:10px"><div class="small muted">
    Tỉ lệ Công đoàn cơ sở được giữ lại, đặt <b>riêng cho Đoàn phí (NLĐ)</b> và <b>Kinh phí công đoàn (DN)</b>, dùng cho bảng phân tách ở
    <b>Báo cáo → Công đoàn</b>. Mỗi khi tỉ lệ thay đổi, hãy thêm một dòng mới với Ngày hiệu lực mới – app tự dùng đúng tỉ lệ theo từng kỳ,
    các kỳ cũ không bị ảnh hưởng. Tỉ lệ nộp Công đoàn Việt Nam = 100% − tỉ lệ giữ lại tương ứng.</div>
    ${admin ? '<button class="btn pri" onclick="tlcdForm(null)">＋ Thêm phiên bản</button>' : ''}</div>
    <div class="tbl-wrap"><table><thead><tr><th>Giữ lại – Đoàn phí NLĐ (%)</th><th>Nộp CĐVN – NLĐ (%)</th>
      <th>Giữ lại – Kinh phí DN (%)</th><th>Nộp CĐVN – DN (%)</th><th>Ngày hiệu lực</th><th>Ghi chú</th><th></th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td><b>${fmtPct(r.tyLeGiuLaiNLD)}</b> ${r === hienTai ? '<span class="badge open">Hiện hành</span>' : ''}</td>
      <td>${fmtPct(100 - r.tyLeGiuLaiNLD)}</td><td><b>${fmtPct(r.tyLeGiuLaiDN)}</b></td><td>${fmtPct(100 - r.tyLeGiuLaiDN)}</td>
      <td>${fmtD(r.ngayHL)}</td><td class="small">${esc(r.ghiChu)}</td>
      <td>${admin ? `<div class="row"><button class="btn sm" onclick="tlcdForm(${r._row})">Sửa</button>
        <button class="btn sm danger" onclick="tlcdDel(${r._row})">Xóa</button></div>` : ''}</td></tr>`).join('')
      || '<tr><td colspan="7" class="muted">Chưa có dữ liệu.</td></tr>'}</tbody></table></div></div>`;
  $('setBody').innerHTML = h;
}
function tlcdForm(row) {
  const r = row ? S.tlcd.find((x) => x._row === row) : {};
  const body = `<form id="tlF" onsubmit="return false"><input type="hidden" name="_row" value="${row || ''}"><div class="form">
    <label><span class="req">Tỉ lệ giữ lại – Đoàn phí công đoàn (NLĐ) (%)</span><input name="tyLeGiuLaiNLD" type="number" min="0" max="100" step="any" value="${r.tyLeGiuLaiNLD ?? ''}"></label>
    <label><span class="req">Tỉ lệ giữ lại – Kinh phí công đoàn (DN) (%)</span><input name="tyLeGiuLaiDN" type="number" min="0" max="100" step="any" value="${r.tyLeGiuLaiDN ?? ''}"></label>
    <label><span class="req">Ngày hiệu lực</span><input name="ngayHL" type="date" value="${esc(r.ngayHL || '')}"></label>
    <label class="full">Ghi chú<input name="ghiChu" value="${esc(r.ghiChu || '')}"></label></div></form>`;
  openModal(row ? 'Sửa tỉ lệ Công đoàn' : 'Thêm phiên bản tỉ lệ Công đoàn', body,
    `<button class="btn" onclick="closeModal()">Hủy</button><button class="btn pri" onclick="tlcdSave()">Lưu</button>`);
}
function tlcdSave() {
  const o = formData('tlF');
  act(async () => { S.tlcd = await run('apiSaveTyLeCD', o); closeModal(); toast('Đã lưu tỉ lệ Công đoàn.', 'ok'); setTLCD(); });
}
async function tlcdDel(row) {
  if (!(await appConfirm('Xóa dòng này?'))) return;
  act(async () => { S.tlcd = await run('apiDeleteTyLeCD', row); toast('Đã xóa.', 'ok'); setTLCD(); });
}
function setInfo() {
  const i = S.info, dis = can('tl_sua') ? '' : 'disabled';
  const f = (k, l, t) => `<label>${l}<input name="${k}" type="${t || 'text'}" value="${esc(i[k] ?? '')}" ${dis}></label>`;
  // Bố cục: 2 cột (Mã công ty | Mã số thuế, Tên công ty | Địa chỉ) rồi 3 cột cho các mức lương
  $('setBody').innerHTML = `<div class="card"><form id="infoF" onsubmit="return false"><div class="form form-info">
    ${f('maCty', 'Mã công ty')}${f('mst', 'Mã số thuế')}
    ${f('tenCty', 'Tên công ty')}${f('diaChi', 'Địa chỉ')}
    ${f('vung', 'Vùng lương tối thiểu')}${f('luongToiThieu', 'Mức lương tối thiểu vùng (để cảnh báo)', 'number')}
    ${f('luongCoSo', 'Mức lương cơ sở (tham khảo)', 'number')}
    </div></form>
    ${can('tl_sua') ? '<div class="row" style="margin-top:14px"><button class="btn pri" onclick="saveInfo()">Lưu</button></div>' : ''}</div>`;
}
function saveInfo() {
  act(async () => {
    S.info = await run('apiSaveInfo', formData('infoF'));
    toast('Đã lưu thông tin chung.', 'ok');
  });
}
function setPB() {
  const dis = can('tl_sua') ? '' : 'disabled';
  $('setBody').innerHTML = `<div class="card"><p class="muted small">Mỗi dòng một Đơn vị/Phòng ban. Danh sách này dùng cho dropdown ở hồ sơ nhân viên.</p>
    <textarea id="pbTxt" rows="14" style="width:100%" ${dis}>${esc(S.phongBan.join('\n'))}</textarea>
    ${can('tl_sua') ? '<div class="row" style="margin-top:10px"><button class="btn pri" onclick="savePB()">Lưu</button></div>' : ''}</div>`;
}
function savePB() {
  act(async () => { S.phongBan = await run('apiSavePhongBan', $('pbTxt').value.split('\n')); toast('Đã lưu phòng ban.', 'ok'); setPB(); });
}
function hieuLucHienTai(ma) {
  const end = S.today + '-31';
  return S.khoan.filter((k) => k.ma === ma && (k.ngayHL || '') <= end)
    .sort((a, b) => ((a.ngayHL || '') < (b.ngayHL || '') ? 1 : -1))[0];
}
function setKhoan() {
  const admin = can('tl_sua');
  const rows = S.khoan.slice().sort((a, b) => (a.doiTuong + a.ma).localeCompare(b.doiTuong + b.ma) || ((a.ngayHL || '') < (b.ngayHL || '') ? 1 : -1));
  let h = `<div class="card"><div class="row between" style="margin-bottom:10px"><div class="small muted">
    Mỗi khoản có thể có nhiều dòng (phiên bản) cùng Mã nhận diện với Ngày hiệu lực khác nhau. Mỗi tháng app tự dùng phiên bản có ngày hiệu lực gần nhất ≤ cuối tháng.
    <br><b>Mức lương đóng tối đa</b>: lương vượt mức thì lấy mức này × tỉ lệ. <b>Mức đóng tối đa</b>: số tiền (lương × tỉ lệ) vượt mức thì lấy mức này.</div>
    ${admin ? '<button class="btn pri" onclick="khoanForm(null,\'new\')">＋ Thêm khoản</button>' : ''}</div>
    <div class="tbl-wrap"><table><thead><tr><th>Mã nhận diện</th><th>Tên khoản</th><th>Đối tượng</th><th class="num">Tỉ lệ (%)</th><th>Mức trần</th>
    <th class="num">Mức tối đa</th><th>Ngày hiệu lực</th><th>Trạng thái</th><th>Chỉ đoàn viên CĐ</th><th>Thuộc quỹ CĐ</th><th>Ghi chú</th><th></th></tr></thead><tbody>`;
  rows.forEach((k) => {
    const cur = hieuLucHienTai(k.ma) === k;
    h += `<tr class="${k.trangThai === 'Ngừng áp dụng' ? 'off' : ''}"><td><b>${esc(k.ma)}</b> ${cur ? '<span class="badge open">Hiện hành</span>' : ''}</td>
      <td>${esc(k.ten)}</td><td>${esc(k.doiTuong)}</td><td class="num">${fmtPct(k.tiLe)}</td><td>${esc(k.loaiTran)}</td>
      <td class="num">${k.loaiTran === 'Không áp dụng' ? '' : fmt(k.mucToiDa)}</td><td>${fmtD(k.ngayHL)}</td><td>${esc(k.trangThai)}</td>
      <td>${esc(k.chiDoanVien)}</td><td>${k.thuocCD === 'Có' ? '<span class="badge info">Có</span>' : ''}</td><td class="small">${esc(k.ghiChu)}</td>
      <td>${admin ? `<div class="row"><button class="btn sm" onclick="khoanForm(${k._row},'edit')">Sửa</button>
        <button class="btn sm" onclick="khoanForm(${k._row},'version')" title="Tạo phiên bản mới với ngày hiệu lực mới">Phiên bản mới</button>
        <button class="btn sm danger" onclick="khoanDel(${k._row})">Xóa</button></div>` : ''}</td></tr>`;
  });
  $('setBody').innerHTML = h + '</tbody></table></div></div>';
}
function khoanForm(row, mode) {
  const k = row ? Object.assign({}, S.khoan.find((x) => x._row === row)) : { doiTuong: 'NLĐ', loaiTran: 'Không áp dụng', trangThai: 'Đang áp dụng', chiDoanVien: 'Không' };
  if (mode === 'version') { delete k._row; k.ngayHL = ''; }
  const L = S.lists;
  const lockMa = mode !== 'new';
  const body = `<form id="khF" onsubmit="return false"><input type="hidden" name="_row" value="${mode === 'edit' ? row : ''}"><div class="form">
    <label><span class="req">Tên khoản trích đóng</span><input name="ten" value="${esc(k.ten || '')}"></label>
    <label><span class="req">Mã nhận diện</span><input name="ma" value="${esc(k.ma || '')}" ${lockMa ? 'readonly' : ''} placeholder="VD: BHXH_NLD"></label>
    <label><span class="req">Đối tượng áp dụng</span><select name="doiTuong" ${lockMa ? 'disabled' : ''}>${opt(L.doiTuong, k.doiTuong)}</select></label>
    <label><span class="req">Tỉ lệ trích đóng mặc định (%)</span><input name="tiLe" type="number" step="any" value="${k.tiLe ?? ''}"></label>
    <label>Mức trần<select name="loaiTran">${opt(L.loaiTran, k.loaiTran)}</select></label>
    <label>Mức tối đa (đồng)<input name="mucToiDa" type="text" inputmode="numeric" value="${moneyVal(k.mucToiDa)}" oninput="onMoneyInput(this)"></label>
    <label><span class="req">Ngày hiệu lực</span><input name="ngayHL" type="date" value="${esc(k.ngayHL || '')}"></label>
    <label>Trạng thái<select name="trangThai">${opt(L.trangThai, k.trangThai)}</select></label>
    <label>Chỉ áp dụng đoàn viên công đoàn<select name="chiDoanVien">${opt(L.coKhong, k.chiDoanVien || 'Không')}</select></label>
    <label>Thuộc quỹ Công đoàn<select name="thuocCD">${opt(L.coKhong, k.thuocCD || 'Không')}</select></label>
    <label class="full">Ghi chú<input name="ghiChu" value="${esc(k.ghiChu || '')}"></label></div></form>
    <div class="alert info" style="margin-top:12px">${mode === 'version'
      ? 'Phiên bản mới giữ nguyên phiên bản cũ để tính lại các tháng trước (truy thu). Để ngừng khoản từ một ngày, tạo phiên bản mới với Trạng thái "Ngừng áp dụng".<br>'
      : ''}"Thuộc quỹ Công đoàn": tick cho khoản đoàn phí (NLĐ) và kinh phí công đoàn (DN) – dùng để tính bảng phân tách Công đoàn ở mục Báo cáo.</div>`;
  openModal(mode === 'new' ? 'Thêm khoản trích đóng' : mode === 'version' ? 'Phiên bản mới – ' + k.ma : 'Sửa khoản ' + k.ma, body,
    `<button class="btn" onclick="closeModal()">Hủy</button><button class="btn pri" onclick="khoanSave()">Lưu</button>`);
}
function khoanSave() {
  const f = $('khF');
  const o = formData('khF');
  o.doiTuong = f.doiTuong.value;
  o._row = o._row ? Number(o._row) : '';
  o.mucToiDa = Number(String(o.mucToiDa || '').replace(/[^\d-]/g, '')) || 0;
  act(async () => { S.khoan = await run('apiSaveKhoan', o); closeModal(); toast('Đã lưu khoản trích.', 'ok'); setKhoan(); });
}
async function khoanDel(row) {
  const k = S.khoan.find((x) => x._row === row);
  if (!(await appConfirm(`Xóa dòng ${k.ma} (hiệu lực ${fmtD(k.ngayHL)})?\nNếu muốn ngừng áp dụng, nên tạo phiên bản mới với trạng thái "Ngừng áp dụng".`))) return;
  act(async () => { S.khoan = await run('apiDeleteKhoan', row); toast('Đã xóa.', 'ok'); setKhoan(); });
}
function setMaPL() {
  const admin = can('tl_sua');
  const ten = {};
  S.khoan.forEach((k) => { ten[k.ma] = k.ten; });
  const show = (s) => String(s || '').split(';').map((x) => x.trim()).filter(Boolean)
    .map((x) => { const p = x.split('='); return `<span class="badge info" title="${esc(ten[p[0]] || '')}">${esc(p[0])}${p[1] ? ' ' + esc(p[1]) + '%' : ''}</span>`; }).join(' ');
  let h = `<div class="card"><div class="row between" style="margin-bottom:10px"><div class="small muted">Mỗi mã phân loại quy định NV thuộc mã đó phải đóng những khoản nào.
    Tỉ lệ ghi bên cạnh (nếu có) là tỉ lệ riêng, thay cho tỉ lệ mặc định.</div>
    ${admin ? '<button class="btn pri" onclick="maplForm(null)">＋ Thêm mã</button>' : ''}</div>
    <div class="tbl-wrap"><table><thead><tr><th>Mã phân loại</th><th>Mô tả</th><th>Trạng thái</th><th>Khoản NLĐ</th><th>Khoản DN</th><th>Ghi chú</th><th></th></tr></thead><tbody>
    ${S.mapl.map((m) => `<tr class="${m.trangThai === 'Ngừng áp dụng' ? 'off' : ''}"><td><b>${esc(m.ma)}</b></td><td>${esc(m.moTa)}</td><td>${esc(m.trangThai)}</td>
      <td>${show(m.khoanNLD)}</td><td>${show(m.khoanDN)}</td><td class="small">${esc(m.ghiChu)}</td>
      <td>${admin ? `<div class="row"><button class="btn sm" onclick="maplForm('${esc(m.ma)}')">Sửa</button>
        <button class="btn sm danger" onclick="maplDel('${esc(m.ma)}')">Xóa</button></div>` : ''}</td></tr>`).join('')
      || '<tr><td colspan="7" class="muted">Chưa có mã phân loại.</td></tr>'}</tbody></table></div></div>`;
  $('setBody').innerHTML = h;
}
function maplForm(ma) {
  const m = ma ? S.mapl.find((x) => x.ma === ma) : { trangThai: 'Đang áp dụng' };
  const sel = {};
  (String(m.khoanNLD || '') + ';' + String(m.khoanDN || '')).split(';').map((x) => x.trim()).filter(Boolean)
    .forEach((x) => { const p = x.split('='); sel[p[0].trim()] = p[1] !== undefined ? p[1].trim() : ''; });
  const codes = [...new Set(S.khoan.map((k) => k.ma))];
  const list = (dt) => codes.map((c) => hieuLucHienTai(c) || S.khoan.find((k) => k.ma === c)).filter((k) => k.doiTuong === dt)
    .map((k) => `<div class="chk-item"><input type="checkbox" data-ma="${esc(k.ma)}" ${k.ma in sel ? 'checked' : ''}>
      <div><b>${esc(k.ma)}</b> <span class="muted small">${esc(k.ten)} · mặc định ${fmtPct(k.tiLe)}%${k.chiDoanVien === 'Có' ? ' · chỉ đoàn viên' : ''}</span></div>
      <input type="number" step="any" placeholder="Tỉ lệ riêng %" data-rate="${esc(k.ma)}" value="${esc(sel[k.ma] || '')}"></div>`).join('')
    || '<div class="muted small">Chưa có khoản nào.</div>';
  const body = `<form id="plF" onsubmit="return false"><div class="form">
    <label><span class="req">Mã phân loại</span><input name="ma" value="${esc(m.ma || '')}" ${ma ? 'readonly' : ''}></label>
    <label>Mô tả<input name="moTa" value="${esc(m.moTa || '')}"></label>
    <label>Trạng thái<select name="trangThai">${opt(S.lists.trangThai, m.trangThai)}</select></label>
    <label>Ghi chú<input name="ghiChu" value="${esc(m.ghiChu || '')}"></label></div>
    <p class="small muted">Tick các khoản áp dụng. Để trống ô "Tỉ lệ riêng" để dùng tỉ lệ mặc định.</p>
    <div class="chk-grid"><div><h3>Người lao động (NLĐ)</h3><div class="chk-list">${list('NLĐ')}</div></div>
    <div><h3>Doanh nghiệp (DN)</h3><div class="chk-list">${list('DN')}</div></div></div></form>`;
  openModal(ma ? 'Sửa mã phân loại ' + ma : 'Thêm mã phân loại', body,
    `<button class="btn" onclick="closeModal()">Hủy</button><button class="btn pri" onclick="maplSave(${ma ? 'false' : 'true'})">Lưu</button>`);
}
function maplSave(isNew) {
  const o = formData('plF');
  o.ds = [];
  $('plF').querySelectorAll('input[data-ma]').forEach((c) => {
    if (!c.checked) return;
    const r = $('plF').querySelector(`input[data-rate="${c.dataset.ma}"]`).value;
    o.ds.push({ ma: c.dataset.ma, tiLe: r === '' ? null : Number(r) });
  });
  act(async () => { S.mapl = await run('apiSaveMaPL', o, isNew); closeModal(); toast('Đã lưu mã phân loại.', 'ok'); setMaPL(); });
}
async function maplDel(ma) {
  if (!(await appConfirm('Xóa mã phân loại ' + ma + '?'))) return;
  act(async () => { S.mapl = await run('apiDeleteMaPL', ma); toast('Đã xóa.', 'ok'); setMaPL(); });
}
function setTrinhKy() {
  S._tk = (S.trinhKy || []).map((x) => ({ vaiTro: x.vaiTro, hoTen: x.hoTen }));
  renderTrinhKy();
}
function renderTrinhKy() {
  const ed = can('tl_sua'), dis = ed ? '' : 'disabled';
  $('setBody').innerHTML = `<div class="card"><p class="muted small">Khối chữ ký in ở cuối mọi báo cáo (nút <b>🖨 In</b> trong tab Báo cáo và file Excel/PDF).
    Xếp từ trái sang phải theo thứ tự dưới đây, tối đa 6 người. Để trống Họ tên nếu muốn ký tay.</p>
    <div class="tbl-wrap"><table><thead><tr><th>#</th><th>Vai trò ký</th><th>Họ tên</th><th></th></tr></thead><tbody>
    ${S._tk.map((x, i) => `<tr><td>${i + 1}</td>
      <td><input value="${esc(x.vaiTro)}" ${dis} placeholder="VD: Người lập biểu" style="width:100%" oninput="S._tk[${i}].vaiTro=this.value;tkPreview()"></td>
      <td><input value="${esc(x.hoTen)}" ${dis} placeholder="VD: Nguyễn Văn A" style="width:100%" oninput="S._tk[${i}].hoTen=this.value;tkPreview()"></td>
      <td>${ed ? `<div class="row"><button class="btn sm" onclick="tkMove(${i},-1)" ${i ? '' : 'disabled'}>↑</button>
        <button class="btn sm" onclick="tkMove(${i},1)" ${i < S._tk.length - 1 ? '' : 'disabled'}>↓</button>
        <button class="btn sm danger" onclick="S._tk.splice(${i},1);renderTrinhKy()">Xóa</button></div>` : ''}</td></tr>`).join('')
      || '<tr><td colspan="4" class="muted">Chưa có người ký.</td></tr>'}
    </tbody></table></div>
    ${ed ? `<div class="row" style="margin-top:10px"><button class="btn" onclick="S._tk.push({vaiTro:'',hoTen:''});renderTrinhKy()" ${S._tk.length >= 6 ? 'disabled' : ''}>＋ Thêm người ký</button>
      <button class="btn pri" onclick="saveTrinhKy()">Lưu</button></div>` : ''}
    <h3 style="margin-top:18px">Xem trước khi in</h3><div id="tkPrev" class="tk-prev"></div></div>`;
  tkPreview();
}
function tkPreview() { $('tkPrev').innerHTML = signBlockHtml(S._tk) || '<span class="muted small">(Không in khối chữ ký)</span>'; }
function tkMove(i, d) { const a = S._tk; [a[i], a[i + d]] = [a[i + d], a[i]]; renderTrinhKy(); }
function saveTrinhKy() {
  act(async () => { S.trinhKy = await run('apiSaveTrinhKy', S._tk); setTrinhKy(); toast('Đã lưu trình ký.', 'ok'); });
}
function setTieuDe() {
  const ed = can('tl_sua'), dis = ed ? '' : 'disabled';
  const list = S.tieuDeList || [];
  if (!list.length) {
    $('setBody').innerHTML = '<div class="alert warn">Phần xử lý trên Google (Code.gs) chưa có chức năng Tiêu đề báo cáo. Hãy cập nhật Code.gs rồi tải lại trang (F5).</div>';
    return;
  }
  let last = '';
  const rows = list.map((x) => {
    const g = x.nhom !== last ? `<tr class="group"><td colspan="${ed ? 3 : 2}">${esc(x.nhom)}</td></tr>` : '';
    last = x.nhom;
    const cur = (S.tieuDe || {})[x.ma] || x.macDinh;
    return g + `<tr><td>${esc(x.moTa)}</td>
      <td><input data-td="${esc(x.ma)}" value="${esc(cur)}" placeholder="${esc(x.macDinh)}" maxlength="200" ${dis} style="width:100%"></td>
      ${ed ? `<td><button class="btn sm" title="Về mặc định: ${esc(x.macDinh)}" onclick="tdReset('${esc(x.ma)}')">↺</button></td>` : ''}</tr>`;
  }).join('');
  $('setBody').innerHTML = `<div class="card"><p class="muted small">Đặt lại tiêu đề các báo cáo và tiêu đề từng bảng bên trong. Dùng trên màn hình Báo cáo,
    khi bấm <b>🖨 In</b> và trong file Excel/PDF xuất ra. Phần tự sinh như <b>– KỲ 11/2026</b>, <b>(12 người)</b> được thêm tự động phía sau.
    Để trống = dùng mặc định.</p>
    <div class="tbl-wrap"><table><thead><tr><th>Trường</th><th>Tiêu đề</th>${ed ? '<th></th>' : ''}</tr></thead><tbody>${rows}</tbody></table></div>
    ${ed ? `<div class="row" style="margin-top:10px"><button class="btn pri" onclick="saveTieuDe()">Lưu</button>
      <button class="btn" onclick="tdMacDinh()">Khôi phục tất cả mặc định</button></div>` : ''}</div>`;
}
function tdReset(ma) {
  const el = document.querySelector(`#setBody input[data-td="${ma}"]`);
  const x = (S.tieuDeList || []).find((t) => t.ma === ma);
  if (el && x) el.value = x.macDinh;
}
function tdApply(r) { S.tieuDe = r.tieuDe; S.tieuDeList = r.list; S.cache = {}; setTieuDe(); }
function saveTieuDe() {
  const m = {};
  document.querySelectorAll('#setBody input[data-td]').forEach((el) => { m[el.dataset.td] = el.value; });
  act(async () => { tdApply(await run('apiSaveTieuDe', m)); toast('Đã lưu tiêu đề báo cáo.', 'ok'); });
}
async function tdMacDinh() {
  if (!(await appConfirm('Khôi phục toàn bộ tiêu đề báo cáo về mặc định?'))) return;
  act(async () => { tdApply(await run('apiMacDinhTieuDe')); toast('Đã khôi phục tiêu đề mặc định.', 'ok'); });
}
function renderPQM() {
  const d = S.pqm;
  if (!d || !$('pqmBox')) return;
  const roles = ['Nhập liệu', 'Xem'];
  let last = '';
  const rows = d.perms.map((p) => {
    const g = p.nhom !== last ? `<tr class="group"><td colspan="4">${esc(p.nhom)}</td></tr>` : '';
    last = p.nhom;
    return g + `<tr><td>${esc(p.moTa)}</td><td class="c"><input type="checkbox" checked disabled title="Admin luôn có toàn quyền"></td>
      ${roles.map((r) => `<td class="c"><input type="checkbox" data-r="${r}" data-p="${p.ma}" ${d.matrix[r][p.ma] ? 'checked' : ''}></td>`).join('')}</tr>`;
  }).join('');
  $('pqmBox').innerHTML = `<div class="card"><div class="row between"><h3 style="margin:0">Ma trận phân quyền theo vai trò</h3>
      <div class="row"><button class="btn" onclick="pqmMacDinh()">Khôi phục mặc định</button><button class="btn pri" onclick="pqmSave()">Lưu ma trận</button></div></div>
    <p class="small muted">Tick để cấp quyền cho từng vai trò. <b>Admin</b> luôn có toàn quyền (không chỉnh được) để tránh tự khóa mình;
      quản lý tài khoản và ma trận này chỉ dành cho Admin. Người đang mở ứng dụng cần tải lại trang (F5) để nhận quyền mới.</p>
    <div class="tbl-wrap"><table class="pqm"><thead><tr><th>Quyền</th><th class="c">Admin</th><th class="c">Nhập liệu</th><th class="c">Xem</th></tr></thead>
    <tbody>${rows}</tbody></table></div></div>`;
}
function pqmSave() {
  const m = { 'Nhập liệu': {}, 'Xem': {} };
  document.querySelectorAll('#pqmBox input[data-r]').forEach((el) => { m[el.dataset.r][el.dataset.p] = el.checked; });
  act(async () => { S.pqm = await run('apiSaveMaTranPQ', m); S.cache = {}; renderPQM(); toast('Đã lưu ma trận phân quyền. Người dùng khác cần tải lại trang (F5).', 'ok'); });
}
async function pqmMacDinh() {
  if (!(await appConfirm('Khôi phục ma trận phân quyền về mặc định?'))) return;
  act(async () => { S.pqm = await run('apiMacDinhMaTranPQ'); S.cache = {}; renderPQM(); toast('Đã khôi phục ma trận mặc định.', 'ok'); });
}
async function setPQ() {
  try {
    await swrFetch('pq', ['apiPhanQuyen'], (d) => { S.pq = d; renderPQ(); },
      () => { $('setBody').innerHTML = '<div class="card muted">Đang tải…</div>'; });
  } catch (e) { /* đã báo lỗi qua toast trong run() */ }
}
function renderPQ() {
  $('setBody').innerHTML = `<div class="card"><div class="row between" style="margin-bottom:10px"><div class="small muted">
    Mỗi tài khoản có 1 vai trò. Quyền chi tiết của từng vai trò chỉnh ở <b>Ma trận phân quyền</b> bên dưới.</div>
    <button class="btn pri" onclick="pqForm(null)">＋ Thêm người dùng</button></div>
    <div class="tbl-wrap"><table><thead><tr><th>Email</th><th>Họ tên</th><th>Vai trò</th><th>Trạng thái</th><th>Ghi chú</th><th></th></tr></thead><tbody>
    ${S.pq.map((p) => `<tr class="${p.trangThai === 'Khóa' ? 'off' : ''}"><td>${esc(p.email)}</td><td>${esc(p.hoTen)}</td>
      <td><span class="badge info">${esc(p.vaiTro)}</span></td><td>${esc(p.trangThai)}</td><td class="small">${esc(p.ghiChu)}</td>
      <td><div class="row"><button class="btn sm" onclick="pqForm('${esc(p.email)}')">Sửa</button>
      <button class="btn sm danger" onclick="pqDel('${esc(p.email)}')">Xóa</button></div></td></tr>`).join('')}</tbody></table></div></div>
    <div id="pqmBox"><div class="card muted">Đang tải ma trận phân quyền…</div></div>`;
  if (S.pqm) renderPQM();
  else runBg('apiMaTranPQ').then((d) => {
    if (d) { S.pqm = d; renderPQM(); } else if ($('pqmBox')) $('pqmBox').innerHTML = '<div class="alert bad">Không tải được ma trận phân quyền. Hãy cập nhật Code.gs mới nhất rồi triển khai Phiên bản mới.</div>';
  });
}
function pqForm(email) {
  const p = email ? S.pq.find((x) => x.email === email) : { vaiTro: 'Nhập liệu', trangThai: 'Hoạt động' };
  openModal(email ? 'Sửa quyền' : 'Thêm người dùng', `<form id="pqF" onsubmit="return false"><div class="form">
    <label><span class="req">Email Google</span><input name="email" type="email" value="${esc(p.email || '')}" ${email ? 'readonly' : ''}></label>
    <label>Họ tên<input name="hoTen" value="${esc(p.hoTen || '')}"></label>
    <label>Vai trò<select name="vaiTro">${opt(S.lists.role, p.vaiTro)}</select></label>
    <label>Trạng thái<select name="trangThai">${opt(S.lists.pqTrangThai, p.trangThai)}</select></label>
    <label class="full">Ghi chú<input name="ghiChu" value="${esc(p.ghiChu || '')}"></label></div></form>`,
    `<button class="btn" onclick="closeModal()">Hủy</button><button class="btn pri" onclick="pqSave()">Lưu</button>`);
}
function pqSave() {
  act(async () => { S.pq = await run('apiSavePQ', formData('pqF')); S.cache.pq = S.pq; closeModal(); toast('Đã lưu phân quyền.', 'ok'); renderPQ(); });
}
async function pqDel(email) {
  if (!(await appConfirm('Xóa quyền của ' + email + '?'))) return;
  act(async () => { S.pq = await run('apiDeletePQ', email); S.cache.pq = S.pq; toast('Đã xóa.', 'ok'); renderPQ(); });
}

// =====================================================================
// NHẬT KÝ
// =====================================================================
async function vNhatKy() {
  try {
    await swrFetch('nhatky', ['apiNhatKy'], (rows) => { renderNhatKy(rows); },
      () => { V().innerHTML = '<h2>Nhật ký thao tác</h2><div class="card muted">Đang tải…</div>'; });
  } catch (e) { /* đã báo lỗi qua toast trong run() */ }
}
function renderNhatKy(rows) {
  V().innerHTML = `<h2>Nhật ký thao tác</h2><div class="card"><p class="small muted">500 thao tác gần nhất.</p><div class="tbl-wrap"><table>
    <thead><tr><th>Thời gian</th><th>Người thực hiện</th><th>Hành động</th><th>Chi tiết</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td class="small">${esc(r.thoiGian)}</td><td class="small">${esc(r.email)}</td><td>${esc(r.hanhDong)}</td>
      <td class="small">${esc(r.chiTiet)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Chưa có.</td></tr>'}</tbody></table></div></div>`;
}


let _booted = false;
export function bootBhxhApp() {
  Object.assign(window, {
    S,
    esc,
    fmt,
    fmtPct,
    fmtD,
    fmtM,
    zfBar,
    zfApply,
    plOrderIndex_,
    nvResigned_,
    rpSortCmp_,
    chartBar,
    chartLine,
    chartLegend,
    chartGroupedBar,
    foldTop,
    chartStackPB,
    chartHBarPB,
    chartAreaMonths,
    chartDonutPB,
    exPerson,
    exIcon,
    moneyVal,
    onMoneyInput,
    moneyNum,
    nextMonth,
    opt,
    kyOpts,
    kyBadge,
    emailToast,
    lyDoForm,
    isRole,
    can,
    td,
    latestKy,
    latestOpenKy,
    getActiveUserEmail,
    setActiveUserEmail,
    switchUser,
    appConfirm,
    api,
    busy,
    run,
    runBg,
    swrFetch,
    invalidateKyCache,
    invalidateNVCache,
    act,
    toast,
    openModal,
    closeModal,
    formData,
    download,
    xuat,
    boot,
    prefetchTabs,
    go,
    refreshKys,
    refreshDanhMuc,
    vTongQuan,
    loadDashboard,
    renderDashboard,
    vKy,
    renderKy,
    taoKy,
    ketQuaTinh,
    tinhKy,
    chotKy,
    guiDeXuat,
    traHoSo,
    moLaiKy,
    xoaKy,
    vNhanVien,
    loadNV,
    afterNVLoaded,
    khoaHoSoGoc,
    nvTemplate,
    nvExport,
    nvImportForm,
    impModeChange,
    readFileB64,
    nvImportSubmit,
    nvImportResult,
    renderNV,
    nvKhoaTitle,
    nvForm,
    ycForm,
    ycSubmit,
    nvSum,
    nvSave,
    nvDel,
    vTruyThu,
    loadTT,
    renderTT,
    ttForm,
    ttPick,
    ttSave,
    ttDel,
    vBaoCao,
    inBaoCao,
    signBlockHtml,
    rpRefilter,
    rpCongDoan,
    renderCongDoan,
    rpChiTiet,
    renderChiTiet,
    rpChiPhi,
    renderChiPhi,
    rpBienDong,
    renderBienDong,
    rpTongHop,
    renderTongHop,
    rpNhanSu,
    renderNhanSu,
    vThietLap,
    setYCML,
    renderYCML,
    ycDuyet,
    ycKhoaLai,
    setTLCD,
    tlcdForm,
    tlcdSave,
    tlcdDel,
    setInfo,
    saveInfo,
    setPB,
    savePB,
    hieuLucHienTai,
    setKhoan,
    khoanForm,
    khoanSave,
    khoanDel,
    setMaPL,
    maplForm,
    maplSave,
    maplDel,
    setTrinhKy,
    renderTrinhKy,
    tkPreview,
    tkMove,
    saveTrinhKy,
    setTieuDe,
    tdReset,
    tdApply,
    saveTieuDe,
    tdMacDinh,
    renderPQM,
    pqmSave,
    pqmMacDinh,
    setPQ,
    renderPQ,
    pqForm,
    pqSave,
    pqDel,
    vNhatKy,
    renderNhatKy
  });
  if (!_booted) {
    _booted = true;
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        const cm = $("confirmModal");
        if (cm && !cm.classList.contains("hidden")) {
          const cancelBtn = $("confirmCancelBtn");
          if (cancelBtn) cancelBtn.click();
          return;
        }
        closeModal();
      }
    });
  }
  boot();
}
