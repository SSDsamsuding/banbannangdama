
const CLOUD_SYNC_CONFIG = {
  endpointUrl: "", //(https://script.google.com/macros/s/AKfycbw-BjnhNEpyo0UMGdC2SBxxrOjfiOicSHgQ6YagV9NcW26ZgIfyj18kWL5GbN6T-jBN4Q/exec)
  pollIntervalMs: 10000 // ดึงข้อมูลอัปเดตทุก 10 วินาที
};

const CLOUD_CACHE_KEY = "bbd_cloud_store_cache_v1";
let cloudSyncTimer = null;
let cloudSyncInFlight = false;
let lastCloudSnapshot = "";

function isCloudSyncEnabled() {
  return typeof CLOUD_SYNC_CONFIG.endpointUrl === "string" &&
    /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/.test(CLOUD_SYNC_CONFIG.endpointUrl.trim());
}

function loadCloudCacheIntoLocal_() {
  try {
    const raw = localStorage.getItem(CLOUD_CACHE_KEY);
    if (!raw) return;
    const store = JSON.parse(raw);
    if (store && typeof store === "object") {
      Object.keys(store).forEach((k) => {
        localStorage.setItem(k, JSON.stringify(store[k]));
      });
    }
  } catch (e) {}
}

function fetchCloudStoreJsonp_() {
  return new Promise((resolve, reject) => {
    const cbName = "bbdCloudCb_" + Date.now() + "_" + Math.floor(Math.random() * 10000);
    const script = document.createElement("script");
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error("Cloud sync timeout"));
    }, 8000);

    function cleanup() {
      clearTimeout(timeout);
      delete window[cbName];
      if (script.parentNode) script.parentNode.removeChild(script);
    }

    window[cbName] = (data) => {
      cleanup();
      resolve(data);
    };

    const sep = CLOUD_SYNC_CONFIG.endpointUrl.includes("?") ? "&" : "?";
    script.src = `${CLOUD_SYNC_CONFIG.endpointUrl.trim()}${sep}callback=${cbName}&_t=${Date.now()}`;
    script.onerror = () => {
      cleanup();
      reject(new Error("Cloud sync script load failed"));
    };
    document.body.appendChild(script);
  });
}

function rerenderAllViewsFromCloud_() {
  if (typeof renderDashboard === "function") renderDashboard();
  if (typeof renderAttendanceChart === "function") renderAttendanceChart();
  if (typeof renderSystemsGrid === "function") renderSystemsGrid();
  if (typeof renderStudentsTable === "function") renderStudentsTable();
  if (typeof renderTeachers30Grid === "function") renderTeachers30Grid();
  if (typeof initSystemsPage === "function" && document.getElementById("systemModuleWorkspace")) {
    renderSystemWorkspace();
  }
  const cat = document.body && document.body.dataset ? document.body.dataset.newsCategory : "";
  if (cat && typeof renderNewsCategoryList === "function") {
    renderNewsCategoryList(cat);
  }
}

async function pullCloudStoreNow(forceRender = false) {
  if (!isCloudSyncEnabled() || cloudSyncInFlight) return;
  cloudSyncInFlight = true;
  try {
    const res = await fetchCloudStoreJsonp_();
    if (!res || !res.ok || !res.store) return;
    const snapshot = JSON.stringify(res.store);
    localStorage.setItem(CLOUD_CACHE_KEY, snapshot);

    Object.keys(res.store).forEach((k) => {
      localStorage.setItem(k, JSON.stringify(res.store[k]));
    });

    if (forceRender || snapshot !== lastCloudSnapshot) {
      lastCloudSnapshot = snapshot;
      rerenderAllViewsFromCloud_();
    }
  } catch (e) {
    // เงียบไว้หากเครือข่ายชั่วคราว ยังใช้งานข้อมูลล่าสุดในเครื่องได้
  } finally {
    cloudSyncInFlight = false;
  }
}

async function pushStoreKeyToCloud(key, value) {
  if (!isCloudSyncEnabled()) return;
  try {
    await fetch(CLOUD_SYNC_CONFIG.endpointUrl.trim(), {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ key, value })
    });
    setTimeout(() => pullCloudStoreNow(false), 1200);
  } catch (e) {}
}

function updateSyncStatusBadge_() {
  const statusEl = document.querySelector(".status");
  if (!statusEl) return;
  if (isCloudSyncEnabled()) {
    statusEl.textContent = "● ซิงก์ออนไลน์ (Google Sheets)";
  } else {
    statusEl.textContent = "● โหมดเครื่องนี้ (ยังไม่ได้เชื่อม Sheets)";
  }
}

function startCloudSyncLoop() {
  loadCloudCacheIntoLocal_();
  updateSyncStatusBadge_();
  if (!isCloudSyncEnabled()) return;
  pullCloudStoreNow(true);
  if (cloudSyncTimer) clearInterval(cloudSyncTimer);
  cloudSyncTimer = setInterval(() => {
    if (!document.hidden) pullCloudStoreNow(false);
  }, CLOUD_SYNC_CONFIG.pollIntervalMs);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) pullCloudStoreNow(false);
  });
}

document.addEventListener("DOMContentLoaded", startCloudSyncLoop);


function formatThaiDateToday() {
  const now = new Date();
  const thaiMonths = [
    "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
    "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"
  ];
  const day = now.getDate();
  const month = thaiMonths[now.getMonth()];
  const buddhistYear = now.getFullYear() + 543;
  return `${day} ${month} ${buddhistYear}`;
}

function updateAttendanceHeadingDate() {
  const el = document.getElementById("attendanceDateHeading");
  if (el) {
    el.textContent = `สถิติการมาเรียนประจำวันที่ ${formatThaiDateToday()}`;
  }
}

const defaultAttendanceData = [
  { level: "อนุบาล 1/1", full: 24, presentMale: 0, presentFemale: 0, present: 0 },
  { level: "อนุบาล 1/2", full: 0, presentMale: 0, presentFemale: 0, present: 0 },
  { level: "อนุบาล 2/1", full: 16, presentMale: 0, presentFemale: 0, present: 0 },
  { level: "อนุบาล 2/2", full: 16, presentMale: 0, presentFemale: 0, present: 0 },
  { level: "อนุบาล 3/1", full: 23, presentMale: 0, presentFemale: 0, present: 0 },
  { level: "อนุบาล 3/2", full: 23, presentMale: 0, presentFemale: 0, present: 0 },
  { level: "ประถมศึกษาปีที่ 1/1", full: 20, presentMale: 0, presentFemale: 0, present: 0 },
  { level: "ประถมศึกษาปีที่ 1/2", full: 21, presentMale: 0, presentFemale: 0, present: 0 },
  { level: "ประถมศึกษาปีที่ 2/1", full: 19, presentMale: 0, presentFemale: 0, present: 0 },
  { level: "ประถมศึกษาปีที่ 2/2", full: 19, presentMale: 0, presentFemale: 0, present: 0 },
  { level: "ประถมศึกษาปีที่ 3/1", full: 16, presentMale: 0, presentFemale: 0, present: 0 },
  { level: "ประถมศึกษาปีที่ 3/2", full: 19, presentMale: 0, presentFemale: 0, present: 0 },
  { level: "ประถมศึกษาปีที่ 4/1", full: 18, presentMale: 0, presentFemale: 0, present: 0 },
  { level: "ประถมศึกษาปีที่ 4/2", full: 17, presentMale: 0, presentFemale: 0, present: 0 },
  { level: "ประถมศึกษาปีที่ 5/1", full: 22, presentMale: 0, presentFemale: 0, present: 0 },
  { level: "ประถมศึกษาปีที่ 5/2", full: 22, presentMale: 0, presentFemale: 0, present: 0 },
  { level: "ประถมศึกษาปีที่ 6/1", full: 29, presentMale: 0, presentFemale: 0, present: 0 },
  { level: "ประถมศึกษาปีที่ 6/2", full: 28, presentMale: 0, presentFemale: 0, present: 0 }
];

const onlineSystemsList = [
  {
    id: "projects",
    icon: "📋",
    title: "ระบบการติดตามโครงการ",
    desc: "ติดตามและแก้ไขความก้าวหน้า งบประมาณ ผู้รับผิดชอบ และสถานะความสำเร็จของโครงการในโรงเรียน",
    internalUrl: "systems.html?tab=projects",
    defaultFormUrl: ""
  },
  {
    id: "student_care",
    icon: "🤝",
    title: "ระบบดูแลช่วยเหลือนักเรียน",
    desc: "บันทึกข้อมูลการเยี่ยมบ้าน คัดกรองนักเรียน 5 ด้าน และการส่งต่อความช่วยเหลือรายบุคคล",
    internalUrl: "systems.html?tab=care",
    defaultFormUrl: ""
  },
  {
    id: "plc",
    icon: "💡",
    title: "ระบบงาน PLC",
    desc: "บันทึกวงรอบชุมชนการเรียนรู้ทางวิชาชีพ (PLC) ปัญหาการเรียนรู้ นวัตกรรม และผลลัพธ์",
    internalUrl: "systems.html?tab=plc",
    defaultFormUrl: ""
  },
  {
    id: "accident",
    icon: "🩺",
    title: "รายงานอุบัติเหตุในสถานศึกษา",
    desc: "แจ้งเหตุและบันทึกข้อมูลอุบัติเหตุในสถานศึกษา สถานที่เกิดเหตุ การปฐมพยาบาล และติดตามอาการ",
    internalUrl: "systems.html?tab=accident",
    defaultFormUrl: ""
  },
  {
    id: "qa",
    icon: "🏅",
    title: "งานประกันคุณภาพ",
    desc: "ติดตามตัวชี้วัดมาตรฐานการศึกษา หลักฐานร่องรอย และการประเมินคุณภาพภายในสถานศึกษา",
    internalUrl: "systems.html?tab=qa",
    defaultFormUrl: ""
  },
  {
    id: "attendance_count",
    icon: "👨‍🎓",
    title: "รายงานจำนวนนักเรียนรายวัน",
    desc: "บันทึกและแก้ไขจำนวนนักเรียนเต็ม มาเรียน และร้อยละ แยกตามห้องเรียน",
    internalUrl: "students.html",
    defaultFormUrl: ""
  }
];

const defaultSystemsRecords = {
  projects: [
    { name: "โครงการส่งเสริมคุณธรรมจริยธรรม (โรงเรียนคุณธรรม สพฐ.)", lead: "งานกิจการนักเรียน", budget: "15,000", progress: 80, status: "กำลังดำเนินการ" },
    { name: "โครงการพัฒนาระบบสารสนเทศและสื่อดิจิทัล", lead: "งานวิชาการ", budget: "12,000", progress: 90, status: "ใกล้เสร็จสมบูรณ์" }
  ],
  care: [
    { student: "เด็กชายตัวอย่าง ใจดี", level: "ประถมศึกษาปีที่ 4/1", category: "เยี่ยมบ้าน / ดูแลรายบุคคล", note: "ติดตามการมาเรียนและสภาพครอบครัวเบื้องต้น", status: "กำลังติดตาม" }
  ],
  plc: [
    { group: "กลุ่มสาระฯ คณิตศาสตร์และปฐมวัย", topic: "การแก้ปัญหาพื้นฐานและการอ่านคล่องเขียนคล่อง", cycle: "วงรอบที่ 1 (PAOR)", outcome: "มีแผนการจัดการเรียนรู้และสื่อประกอบ", status: "บันทึกแล้ว" }
  ],
  accident: [
    {
      date: "2026-11-18",
      hazardType: "2. ภัยที่เกิดจากอุบัติเหตุ(Accident)",
      hazardCause: "2.5 ภัยจากอาคารเรียน สิ่งก่อสร้างหรืออุปกรณ์ชำรุด",
      location: "ลานอเนกประสงค์ / สนาม",
      detail: "หกล้มถลอกเล็กน้อยขณะทำกิจกรรม",
      firstAid: "ปฐมพยาบาลเบื้องต้นและแจ้งผู้ปกครอง",
      status: "หายเป็นปกติ"
    }
  ],
  qa: [
    { standard: "มาตรฐานที่ 1 คุณภาพของผู้เรียน", indicator: "ผลสัมฤทธิ์ทางการเรียนและคุณลักษณะอันพึงประสงค์", evidence: "แบบประเมินคุณธรรม 3 ด้าน และผลทดสอบ", progress: 85, status: "รวบรวมหลักฐาน" },
    { standard: "มาตรฐานที่ 2 กระบวนการบริหารและการจัดการ", indicator: "การบริหารจัดการเชิงระบบและมีส่วนร่วม", evidence: "แผนปฏิบัติการและรายงานผลการดำเนินงาน", progress: 90, status: "พร้อมประเมิน" }
  ]
};

function getSchoolData() {
  const saved = localStorage.getItem('ban_bannang_dama_attendance');
  if (saved) {
    try { return JSON.parse(saved); } catch (e) { return defaultAttendanceData; }
  }
  return defaultAttendanceData;
}

function saveSchoolData(data) {
  localStorage.setItem('ban_bannang_dama_attendance', JSON.stringify(data));
}

function getFormLinks() {
  const saved = localStorage.getItem('ban_bannang_dama_form_links');
  if (saved) {
    try { return JSON.parse(saved); } catch (e) { return {}; }
  }
  return {};
}

function saveFormLinks(links) {
  localStorage.setItem('ban_bannang_dama_form_links', JSON.stringify(links));
}

function getSystemsRecords() {
  const saved = localStorage.getItem('ban_bannang_dama_systems_records_v1');
  if (saved) {
    try { return JSON.parse(saved); } catch (e) { return defaultSystemsRecords; }
  }
  return defaultSystemsRecords;
}

function saveSystemsRecords(records) {
  localStorage.setItem('ban_bannang_dama_systems_records_v1', JSON.stringify(records));
}

function toggleMenu() {
  const nav = document.getElementById('mainNav');
  if (nav) nav.classList.toggle('active');
}

function showNotice(msg) {
  const notice = document.getElementById('notice');
  if (!notice) return;
  notice.textContent = msg;
  notice.classList.add('show');
  setTimeout(() => { notice.classList.remove('show'); }, 4000);
}

function normalizeRowCounts(item) {
  const hasFullSplit = item.fullMale !== undefined || item.fullFemale !== undefined;
  const hasPresentSplit = item.presentMale !== undefined || item.presentFemale !== undefined;

  let fullMale = Number(item.fullMale) || 0;
  let fullFemale = Number(item.fullFemale) || 0;
  if (!hasFullSplit && item.full !== undefined) {
    const totalFull = Number(item.full) || 0;
    fullMale = Math.ceil(totalFull / 2);
    fullFemale = Math.floor(totalFull / 2);
  }

  let presentMale = Number(item.presentMale) || 0;
  let presentFemale = Number(item.presentFemale) || 0;
  if (!hasPresentSplit && item.present !== undefined) {
    const totalPresent = Number(item.present) || 0;
    const totalFullCalc = fullMale + fullFemale;
    if (totalFullCalc > 0) {
      presentMale = Math.min(fullMale, Math.round((totalPresent * fullMale) / totalFullCalc));
      presentFemale = Math.min(fullFemale, Math.max(0, totalPresent - presentMale));
    } else {
      presentMale = Math.ceil(totalPresent / 2);
      presentFemale = Math.floor(totalPresent / 2);
    }
  }

  const fullTotal = fullMale + fullFemale;
  const presentTotal = presentMale + presentFemale;
  return { fullMale, fullFemale, fullTotal, presentMale, presentFemale, presentTotal };
}

function calculateTotals(data) {
  let totalFullMale = 0;
  let totalFullFemale = 0;
  let totalFull = 0;
  let totalPresentMale = 0;
  let totalPresentFemale = 0;
  let totalPresent = 0;

  data.forEach(item => {
    const c = normalizeRowCounts(item);
    totalFullMale += c.fullMale;
    totalFullFemale += c.fullFemale;
    totalFull += c.fullTotal;
    totalPresentMale += c.presentMale;
    totalPresentFemale += c.presentFemale;
    totalPresent += c.presentTotal;
  });

  const percent = totalFull > 0 ? ((totalPresent / totalFull) * 100).toFixed(2) : "0.00";
  return {
    totalFullMale,
    totalFullFemale,
    totalFull,
    totalPresentMale,
    totalPresentFemale,
    totalPresent,
    percent
  };
}

function renderDashboard() {
  const data = getSchoolData();
  const { totalFull, totalPresent, percent } = calculateTotals(data);

  const elTotal = document.getElementById('stat-total-students');
  const elPresent = document.getElementById('stat-present-today');
  const elPercent = document.getElementById('stat-percent-today');
  const elProjects = document.getElementById('stat-projects-count');

  if (elTotal) elTotal.textContent = totalFull + " คน";
  if (elPresent) elPresent.textContent = totalPresent + " คน";
  if (elPercent) elPercent.textContent = percent + "%";

  if (elProjects) {
    const recs = getSystemsRecords();
    const projs = recs.projects || [];
    const avgPct = projs.length > 0
      ? Math.round(projs.reduce((sum, p) => sum + (Number(p.progress) || 0), 0) / projs.length)
      : 0;
    elProjects.textContent = `${projs.length} โครงการ (${avgPct}%)`;
  }
}

let attendanceChartInstance = null;
function renderAttendanceChart() {
  const canvas = document.getElementById('attendanceChart');
  if (!canvas || typeof Chart === 'undefined') return;

  const filtered = getSchoolData().map(item => ({ item, c: normalizeRowCounts(item) })).filter(({ c }) => c.fullTotal > 0);
  const labels = filtered.map(({ item }) => item.level);
  const fullValues = filtered.map(({ c }) => c.fullTotal);
  const presentValues = filtered.map(({ c }) => c.presentTotal);

  if (attendanceChartInstance) {
    attendanceChartInstance.destroy();
  }

  attendanceChartInstance = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [
        {
          label: 'จำนวนนักเรียนเต็ม (คน)',
          data: fullValues,
          backgroundColor: '#93c5fd',
          borderColor: '#3b82f6',
          borderWidth: 1,
          borderRadius: 4
        },
        {
          label: 'รวมมาเรียนวันนี้ (คน)',
          data: presentValues,
          backgroundColor: '#1d4ed8',
          borderColor: '#1e3a8a',
          borderWidth: 1,
          borderRadius: 4
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top' },
        title: {
          display: true,
          text: 'กราฟเปรียบเทียบจำนวนนักเรียนเต็มกับรวมมาเรียนวันนี้ แยกตามระดับชั้น',
          font: { size: 15 }
        }
      },
      scales: {
        x: {
          ticks: {
            maxRotation: 90,
            minRotation: 90,
            font: { size: 12 }
          }
        },
        y: {
          beginAtZero: true,
          title: { display: true, text: 'จำนวนนักเรียน (คน)' }
        }
      }
    }
  });
}

function renderSystemsGrid() {
  const grid = document.getElementById('systemsGrid');
  if (!grid) return;

  const savedLinks = getFormLinks();
  grid.innerHTML = '';

  onlineSystemsList.forEach(sys => {
    const customUrl = (savedLinks[sys.id] || sys.defaultFormUrl || '').trim();
    const hasCustomForm = customUrl.length > 0;
    const actionLabel = hasCustomForm
      ? 'เปิด Google Form →'
      : (sys.internalUrl ? 'เปิดใช้งานระบบ →' : 'ตั้งค่าลิงก์ Form →');

    const card = document.createElement('div');
    card.className = 'system-card';
    card.innerHTML = `
      <div onclick="handleSystemClick('${sys.id}')" style="cursor: pointer;">
        <span class="icon">${sys.icon}</span>
        <h3>${sys.title}</h3>
        <p>${sys.desc}</p>
      </div>
      <div class="card-footer-row">
        <span class="card-link-tag" onclick="handleSystemClick('${sys.id}')" style="cursor: pointer;">${actionLabel}</span>
        <button type="button" class="mini-link-btn" onclick="openFormLinkModal('${sys.id}')">🔗 ลิงก์ Form</button>
      </div>
    `;
    grid.appendChild(card);
  });
}

function handleSystemClick(systemId) {
  const sys = onlineSystemsList.find(s => s.id === systemId);
  if (!sys) return;

  const savedLinks = getFormLinks();
  const customUrl = (savedLinks[systemId] || sys.defaultFormUrl || '').trim();

  if (customUrl) {
    window.open(customUrl, '_blank', 'noopener,noreferrer');
    return;
  }

  if (sys.internalUrl) {
    window.location.href = sys.internalUrl;
    return;
  }

  openFormLinkModal(systemId);
}

function openFormLinkModal(systemId) {
  const sys = onlineSystemsList.find(s => s.id === systemId);
  if (!sys) return;

  const savedLinks = getFormLinks();
  const modal = document.getElementById('formLinkModal');
  if (!modal) return;

  document.getElementById('formSystemId').value = systemId;
  document.getElementById('formSystemTitle').textContent = sys.title;
  document.getElementById('googleFormUrlInput').value = savedLinks[systemId] || sys.defaultFormUrl || '';
  modal.classList.add('open');
}

function closeFormLinkModal() {
  const modal = document.getElementById('formLinkModal');
  if (modal) modal.classList.remove('open');
}

function saveFormLink(event) {
  event.preventDefault();
  const systemId = document.getElementById('formSystemId').value;
  const urlVal = document.getElementById('googleFormUrlInput').value.trim();

  if (urlVal && !/^https?:\/\//i.test(urlVal)) {
    alert("กรุณากรอกลิงก์ที่ขึ้นต้นด้วย https:// หรือ http:// ครับ");
    return;
  }

  const links = getFormLinks();
  links[systemId] = urlVal;
  saveFormLinks(links);

  closeFormLinkModal();
  renderSystemsGrid();
  showNotice(urlVal ? "บันทึกลิงก์ Google Form เรียบร้อยแล้ว" : "ล้างลิงก์ Google Form เรียบร้อยแล้ว");
}

let currentHomeFilter = 'all';
function filterHomeSections(category, btnEl) {
  currentHomeFilter = category;
  document.querySelectorAll('#homeFilterPills .filter-pill').forEach(btn => btn.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  applyHomeSearch();
}

function applyHomeSearch() {
  const queryInput = document.getElementById('homeSearchInput');
  const q = queryInput ? queryInput.value.trim().toLowerCase() : '';

  const secSystems = document.getElementById('systems');
  const secNews = document.getElementById('news');
  const secPeople = document.getElementById('people');

  if (secSystems) {
    secSystems.style.display = (currentHomeFilter === 'all' || currentHomeFilter === 'systems') ? '' : 'none';
    secSystems.querySelectorAll('.system-card').forEach(card => {
      const txt = card.textContent.toLowerCase();
      card.style.display = (!q || txt.includes(q)) ? '' : 'none';
    });
  }

  if (secNews) {
    secNews.style.display = (currentHomeFilter === 'all' || currentHomeFilter === 'news') ? '' : 'none';
    secNews.querySelectorAll('.news-card-link').forEach(link => {
      const txt = link.textContent.toLowerCase();
      link.style.display = (!q || txt.includes(q)) ? '' : 'none';
    });
  }

  if (secPeople) {
    secPeople.style.display = (currentHomeFilter === 'all' || currentHomeFilter === 'people') ? '' : 'none';
    secPeople.querySelectorAll('.people-card-link').forEach(link => {
      const txt = link.textContent.toLowerCase();
      link.style.display = (!q || txt.includes(q)) ? '' : 'none';
    });
  }
}

let currentStudentFilter = 'all';
function filterStudentsGroup(group, btnEl) {
  currentStudentFilter = group;
  document.querySelectorAll('#studentFilterPills .filter-pill').forEach(btn => btn.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  renderStudentsTable();
}

function renderStudentsTable() {
  updateAttendanceHeadingDate();
  const tbody = document.getElementById('studentTableBody');
  const tfoot = document.getElementById('studentTableFoot');
  if (!tbody) return;

  const data = getSchoolData();
  const searchEl = document.getElementById('studentSearchInput');
  const q = searchEl ? searchEl.value.trim().toLowerCase() : '';

  tbody.innerHTML = '';

  data.forEach((item, idx) => {
    const isKindergarten = item.level.includes('อนุบาล');
    if (currentStudentFilter === 'kindergarten' && !isKindergarten) return;
    if (currentStudentFilter === 'primary' && isKindergarten) return;
    if (q && !item.level.toLowerCase().includes(q)) return;

    const c = normalizeRowCounts(item);
    const pct = c.fullTotal > 0 ? ((c.presentTotal / c.fullTotal) * 100).toFixed(2) + "%" : "ยังไม่เปิดรับ";
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td class="text-center">${idx + 1}</td>
      <td><strong>${item.level}</strong></td>
      <td class="text-center">${c.fullMale}</td>
      <td class="text-center">${c.fullFemale}</td>
      <td class="text-center" style="color: #1d4ed8; font-weight: 600;">${c.presentMale}</td>
      <td class="text-center" style="color: #be185d; font-weight: 600;">${c.presentFemale}</td>
      <td class="text-center total-col">${c.presentTotal}</td>
      <td class="text-center">${pct}</td>
      <td class="text-center">
        <button class="blue-btn" style="padding: 0.3rem 0.7rem; font-size: 0.8rem;" onclick="openEditModal(${idx})">แก้ไข</button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  if (tfoot) {
    const totals = calculateTotals(data);
    tfoot.innerHTML = `
      <tr>
        <td colspan="2" class="text-right">รวมทั้งหมดทั้งโรงเรียน (18 ห้องเรียน)</td>
        <td class="text-center">${totals.totalFullMale}</td>
        <td class="text-center">${totals.totalFullFemale}</td>
        <td class="text-center" style="color: #1d4ed8;">${totals.totalPresentMale}</td>
        <td class="text-center" style="color: #be185d;">${totals.totalPresentFemale}</td>
        <td class="text-center total-col">${totals.totalPresent} คน</td>
        <td class="text-center" style="color: #15803d;">${totals.percent}%</td>
        <td></td>
      </tr>
    `;
  }
}

function filterStaffCards() {
  const input = document.getElementById('staffSearchInput');
  const q = input ? input.value.trim().toLowerCase() : '';
  document.querySelectorAll('.searchable-staff').forEach(card => {
    const txt = card.textContent.toLowerCase();
    card.style.display = (!q || txt.includes(q)) ? '' : 'none';
  });
}

const TEACHERS_STORAGE_KEY = 'ban_bannang_dama_teachers_30_v1';

function buildDefaultTeachers30() {
  const list = [];
  for (let i = 1; i <= 30; i++) {
    list.push({
      id: i,
      name: `ครูคนที่ ${i}`,
      role: `บุคลากรครู ลำดับที่ ${i}`,
      siteUrl: "",
      photo: ""
    });
  }
  return list;
}

function getTeachers30Data() {
  const saved = localStorage.getItem(TEACHERS_STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length === 30) return parsed;
    } catch (e) {}
  }
  return buildDefaultTeachers30();
}

function saveTeachers30Data(list) {
  localStorage.setItem(TEACHERS_STORAGE_KEY, JSON.stringify(list));
}

function renderTeachers30Grid() {
  const grid = document.getElementById('teachers30Grid');
  if (!grid) return;

  const teachers = getTeachers30Data();
  grid.innerHTML = '';

  teachers.forEach((t, idx) => {
    const hasPhoto = Boolean(t.photo && t.photo.trim());
    const avatarContent = hasPhoto
      ? `<img src="${t.photo.replace(/"/g, '&quot;')}" alt="${(t.name || '').replace(/"/g, '&quot;')}">`
      : (idx % 2 === 0 ? '👩‍🏫' : '👨‍🏫');

    const safeUrl = (t.siteUrl || '').trim();
    const hasValidUrl = /^https?:\/\//i.test(safeUrl);
    const linkRowHtml = hasValidUrl
      ? `<a href="${safeUrl.replace(/"/g, '&quot;')}" target="_blank" rel="noopener noreferrer" class="staff-site-link">🌐 เปิด Google Site →</a>`
      : `<span style="display:block; margin-top:0.65rem; font-size:0.8rem; color:var(--text-muted);">ยังไม่ได้เพิ่มลิงก์ Google Site</span>`;

    const card = document.createElement('div');
    card.className = 'staff-card searchable-staff';
    card.innerHTML = `
      <div class="staff-avatar">${avatarContent}</div>
      <h3>${(t.name || `ครูคนที่ ${idx + 1}`).replace(/</g, '&lt;')}</h3>
      <p style="color: var(--text-muted); font-size: 0.88rem;">${(t.role || '').replace(/</g, '&lt;')}</p>
      ${linkRowHtml}
      <div class="staff-actions">
        <button type="button" class="mini-link-btn" onclick="openTeacherLinkModal(${idx})">✏️ ข้อมูล / ลิงก์</button>
        <button type="button" class="mini-link-btn" onclick="openTeacherImageModal(${idx})">🖼️ แก้ไขภาพ</button>
      </div>
    `;
    grid.appendChild(card);
  });

  applyHomeSearchIfStaff();
}

function applyHomeSearchIfStaff() {
  const input = document.getElementById('staffSearchInput');
  if (input && input.value.trim()) {
    filterStaffCards();
  }
}

function openTeacherLinkModal(index) {
  const teachers = getTeachers30Data();
  const t = teachers[index];
  if (!t) return;

  document.getElementById('teacherLinkIndex').value = index;
  document.getElementById('teacherLinkModalTitle').textContent = `ลำดับที่ ${index + 1}`;
  document.getElementById('teacherNameInput').value = t.name || `ครูคนที่ ${index + 1}`;
  const roleInput = document.getElementById('teacherRoleInput');
  if (roleInput) roleInput.value = t.role || `บุคลากรครู ลำดับที่ ${index + 1}`;
  document.getElementById('teacherSiteUrlInput').value = t.siteUrl || '';
  document.getElementById('teacherLinkModal').classList.add('open');
}

function closeTeacherLinkModal() {
  const modal = document.getElementById('teacherLinkModal');
  if (modal) modal.classList.remove('open');
}

function saveTeacherSiteLink(event) {
  event.preventDefault();
  const idx = Number(document.getElementById('teacherLinkIndex').value);
  const nameVal = document.getElementById('teacherNameInput').value.trim();
  const roleInput = document.getElementById('teacherRoleInput');
  const roleVal = roleInput ? roleInput.value.trim() : '';
  const urlVal = document.getElementById('teacherSiteUrlInput').value.trim();

  if (urlVal && !/^https?:\/\//i.test(urlVal)) {
    alert("กรุณากรอกลิงก์ Google Site ที่ขึ้นต้นด้วย https:// หรือ http:// ครับ");
    return;
  }

  const teachers = getTeachers30Data();
  if (!teachers[idx]) return;
  teachers[idx].name = nameVal || `ครูคนที่ ${idx + 1}`;
  teachers[idx].role = roleVal || `บุคลากรครู ลำดับที่ ${idx + 1}`;
  teachers[idx].siteUrl = urlVal;
  saveTeachers30Data(teachers);

  closeTeacherLinkModal();
  renderTeachers30Grid();
  showNotice(`บันทึกข้อมูลและลิงก์ของ "${teachers[idx].name}" เรียบร้อยแล้ว`);
}

let pendingUploadedTeacherPhoto = null;

function renderImagePreviewBox(photoSrc, fallbackEmoji) {
  const box = document.getElementById('teacherImgPreviewBox');
  if (!box) return;
  if (photoSrc && photoSrc.trim()) {
    box.innerHTML = `<img src="${photoSrc.replace(/"/g, '&quot;')}" alt="ตัวอย่างรูปภาพ">`;
  } else {
    box.innerHTML = fallbackEmoji;
  }
}

function openTeacherImageModal(index) {
  const teachers = getTeachers30Data();
  const t = teachers[index];
  if (!t) return;

  pendingUploadedTeacherPhoto = null;
  document.getElementById('teacherImgIndex').value = index;
  document.getElementById('teacherImgModalTitle').textContent = t.name || `ครูคนที่ ${index + 1}`;
  document.getElementById('teacherImgFileInput').value = '';

  const isUrl = /^https?:\/\//i.test((t.photo || '').trim());
  document.getElementById('teacherImgUrlInput').value = isUrl ? t.photo : '';
  renderImagePreviewBox(t.photo || '', index % 2 === 0 ? '👩‍🏫' : '👨‍🏫');
  document.getElementById('teacherImageModal').classList.add('open');
}

function closeTeacherImageModal() {
  pendingUploadedTeacherPhoto = null;
  const modal = document.getElementById('teacherImageModal');
  if (modal) modal.classList.remove('open');
}

function handleTeacherFileUpload(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    pendingUploadedTeacherPhoto = e.target.result;
    document.getElementById('teacherImgUrlInput').value = '';
    renderImagePreviewBox(pendingUploadedTeacherPhoto, '👩‍🏫');
  };
  reader.readAsDataURL(file);
}

function previewTeacherImageUrl(urlVal) {
  const trimmed = (urlVal || '').trim();
  pendingUploadedTeacherPhoto = null;
  const idx = Number(document.getElementById('teacherImgIndex').value) || 0;
  renderImagePreviewBox(trimmed, idx % 2 === 0 ? '👩‍🏫' : '👨‍🏫');
}

function clearTeacherImage() {
  pendingUploadedTeacherPhoto = '';
  document.getElementById('teacherImgFileInput').value = '';
  document.getElementById('teacherImgUrlInput').value = '';
  const idx = Number(document.getElementById('teacherImgIndex').value) || 0;
  renderImagePreviewBox('', idx % 2 === 0 ? '👩‍🏫' : '👨‍🏫');
}

function saveTeacherImage(event) {
  event.preventDefault();
  const idx = Number(document.getElementById('teacherImgIndex').value);
  const urlVal = document.getElementById('teacherImgUrlInput').value.trim();

  let finalPhoto = '';
  if (pendingUploadedTeacherPhoto !== null) {
    finalPhoto = pendingUploadedTeacherPhoto;
  } else if (urlVal) {
    if (!/^https?:\/\//i.test(urlVal)) {
      alert("กรุณากรอกลิงก์รูปภาพที่ขึ้นต้นด้วย https:// หรือ http:// ครับ");
      return;
    }
    finalPhoto = urlVal;
  } else {
    const teachers = getTeachers30Data();
    finalPhoto = teachers[idx] ? (teachers[idx].photo || '') : '';
  }

  const teachers = getTeachers30Data();
  if (!teachers[idx]) return;
  teachers[idx].photo = finalPhoto;
  saveTeachers30Data(teachers);

  closeTeacherImageModal();
  renderTeachers30Grid();
  showNotice(`อัปเดตภาพของ "${teachers[idx].name}" เรียบร้อยแล้ว`);
}

function resetStaffDirectory() {
  if (confirm("ต้องการรีเซ็ตข้อมูลครูทั้ง 30 ท่าน (ชื่อ ลิงก์ Google Site และรูปภาพ) กลับเป็นค่าเริ่มต้นใช่หรือไม่?")) {
    localStorage.removeItem(TEACHERS_STORAGE_KEY);
    renderTeachers30Grid();
    showNotice("รีเซ็ตข้อมูลบุคลากร 30 ท่านเรียบร้อยแล้ว");
  }
}

function updateEditModalPreview() {
  const fullM = Math.max(0, Number(document.getElementById('editFullMaleInput')?.value) || 0);
  const fullF = Math.max(0, Number(document.getElementById('editFullFemaleInput')?.value) || 0);
  const presM = Math.max(0, Number(document.getElementById('editPresentMaleInput')?.value) || 0);
  const presF = Math.max(0, Number(document.getElementById('editPresentFemaleInput')?.value) || 0);

  const fullTotal = fullM + fullF;
  const presTotal = presM + presF;
  const pct = fullTotal > 0 ? ((presTotal / fullTotal) * 100).toFixed(2) : "0.00";

  const sumEl = document.getElementById('editModalSummary');
  if (sumEl) {
    sumEl.innerHTML = `
      <span>ยอดเต็มรวม: <strong>${fullTotal}</strong> คน (ช.${fullM} / ญ.${fullF})</span>
      <span>รวมมาเรียน: <strong>${presTotal}</strong> คน</span>
      <span>ร้อยละ: <strong>${pct}%</strong></span>
    `;
  }
}

function openEditModal(index) {
  const data = getSchoolData();
  const item = data[index];
  if (!item) return;

  const c = normalizeRowCounts(item);
  document.getElementById('editIndex').value = index;
  document.getElementById('editLevelName').textContent = item.level;
  document.getElementById('editFullMaleInput').value = c.fullMale;
  document.getElementById('editFullFemaleInput').value = c.fullFemale;
  document.getElementById('editPresentMaleInput').value = c.presentMale;
  document.getElementById('editPresentFemaleInput').value = c.presentFemale;
  updateEditModalPreview();
  document.getElementById('editModal').classList.add('open');
}

function closeEditModal() {
  const modal = document.getElementById('editModal');
  if (modal) modal.classList.remove('open');
}

function saveEditedRow(event) {
  event.preventDefault();
  const index = Number(document.getElementById('editIndex').value);
  const fullMale = Math.max(0, Number(document.getElementById('editFullMaleInput').value) || 0);
  const fullFemale = Math.max(0, Number(document.getElementById('editFullFemaleInput').value) || 0);
  const presentMale = Math.max(0, Number(document.getElementById('editPresentMaleInput').value) || 0);
  const presentFemale = Math.max(0, Number(document.getElementById('editPresentFemaleInput').value) || 0);

  if (presentMale > fullMale) {
    alert("จำนวนนักเรียนชายที่มาเรียนต้องไม่มากกว่าจำนวนนักเรียนชายเต็มครับ");
    return;
  }
  if (presentFemale > fullFemale) {
    alert("จำนวนนักเรียนหญิงที่มาเรียนต้องไม่มากกว่าจำนวนนักเรียนหญิงเต็มครับ");
    return;
  }

  const fullTotal = fullMale + fullFemale;
  const presentTotal = presentMale + presentFemale;

  const data = getSchoolData();
  data[index] = {
    ...data[index],
    fullMale,
    fullFemale,
    presentMale,
    presentFemale,
    full: fullTotal,
    present: presentTotal
  };
  saveSchoolData(data);

  closeEditModal();
  renderStudentsTable();
  renderDashboard();
  renderAttendanceChart();
  showNotice(`บันทึกข้อมูลชั้น ${data[index].level} (มาเรียนรวม ${presentTotal} คน) เรียบร้อยแล้ว`);
}

function resetDefaultData() {
  if (confirm("ต้องการรีเซ็ตยอดมาเรียนวันนี้ (ชาย/หญิง) เป็น 0 ทุกชั้นใช่หรือไม่?")) {
    const current = getStudentsData().map(item => ({
      ...item,
      presentMale: 0,
      presentFemale: 0,
      present: 0
    }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    renderStudentsTable();
    updateDashboardStats();
    showNotice("รีเซ็ตยอดมาเรียนวันนี้ (ชาย/หญิง) เป็น 0 ทุกชั้นเรียบร้อยแล้ว");
  }
}

let activeSystemTab = 'projects';
function initSystemsPage() {
  const container = document.getElementById('systemModuleWorkspace');
  if (!container) return;

  const params = new URLSearchParams(window.location.search);
  const tabParam = params.get('tab');
  if (['projects', 'care', 'plc', 'accident', 'qa'].includes(tabParam)) {
    activeSystemTab = tabParam;
  }
  switchSystemTab(activeSystemTab);
}

function switchSystemTab(tabKey, btnEl) {
  activeSystemTab = tabKey;
  document.querySelectorAll('#systemTabs .filter-pill').forEach(b => b.classList.remove('active'));
  if (btnEl) {
    btnEl.classList.add('active');
  } else {
    const targetBtn = document.querySelector(`#systemTabs .filter-pill[data-tab="${tabKey}"]`);
    if (targetBtn) targetBtn.classList.add('active');
  }
  renderSystemWorkspace();
}

function renderSystemWorkspace() {
  const workspace = document.getElementById('systemModuleWorkspace');
  if (!workspace) return;

  const records = getSystemsRecords();
  const searchEl = document.getElementById('systemRecordSearch');
  const q = searchEl ? searchEl.value.trim().toLowerCase() : '';

  if (activeSystemTab === 'projects') {
    const allProjects = records.projects || [];
    const mapped = allProjects.map((r, originalIdx) => ({ r, originalIdx }))
      .filter(({ r }) => !q || JSON.stringify(r).toLowerCase().includes(q));

    workspace.innerHTML = `
      <div class="section-head">
        <div>
          <span class="eyebrow">PROJECT TRACKING SYSTEM</span>
          <h2>📋 ระบบการติดตามโครงการ</h2>
        </div>
        <button class="blue-btn" onclick="openRecordModal('projects')">+ เพิ่มรายการติดตามโครงการ</button>
      </div>
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>ชื่อโครงการ</th>
              <th>ผู้รับผิดชอบ</th>
              <th class="text-right">งบประมาณ (บาท)</th>
              <th class="text-center">ความก้าวหน้า (%)</th>
              <th class="text-center">สถานะ</th>
              <th class="text-center">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${mapped.map(({ r, originalIdx }) => {
              const pct = Math.min(100, Math.max(0, Number(r.progress) || 0));
              const isDone = pct >= 100;
              return `
              <tr>
                <td><strong>${r.name}</strong></td>
                <td>${r.lead}</td>
                <td class="text-right">${r.budget}</td>
                <td class="text-center">
                  <div class="progress-cell-wrap">
                    <div style="display:flex; align-items:center; gap:0.4rem;">
                      <strong>${pct}%</strong>
                      <button type="button" class="mini-link-btn" title="อัปเดตความก้าวหน้า" onclick="openQuickProgressModal(${originalIdx})">ปรับ %</button>
                    </div>
                    <div class="progress-track">
                      <div class="progress-fill ${isDone ? 'done' : ''}" style="width: ${pct}%;"></div>
                    </div>
                  </div>
                </td>
                <td class="text-center">${r.status}</td>
                <td class="text-center">
                  <div style="display:flex; justify-content:center; gap:0.35rem; flex-wrap:wrap;">
                    <button type="button" class="mini-link-btn" onclick="openRecordModal('projects', ${originalIdx})">✏️ แก้ไข</button>
                    <button type="button" class="mini-danger-btn" onclick="deleteSystemRecord('projects', ${originalIdx})">ลบ</button>
                  </div>
                </td>
              </tr>
            `;
            }).join('') || '<tr><td colspan="6" class="text-center">ไม่พบข้อมูล</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  } else if (activeSystemTab === 'care') {
    const list = (records.care || []).map((r, i) => ({ r, i }))
      .filter(({ r }) => !q || JSON.stringify(r).toLowerCase().includes(q));
    workspace.innerHTML = `
      <div class="section-head">
        <div>
          <span class="eyebrow">STUDENT CARE & SUPPORT SYSTEM</span>
          <h2>🤝 ระบบดูแลช่วยเหลือนักเรียน</h2>
        </div>
        <button class="blue-btn" onclick="openRecordModal('care')">+ บันทึกการดูแลช่วยเหลือนักเรียน</button>
      </div>
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>ชื่อ-สกุล นักเรียน</th>
              <th>ระดับชั้น</th>
              <th>ประเภทการดูแล</th>
              <th>บันทึกการเยี่ยมบ้าน / การช่วยเหลือ</th>
              <th class="text-center">สถานะ</th>
              <th class="text-center">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(({ r, i }) => `
              <tr>
                <td><strong>${r.student}</strong></td>
                <td>${r.level}</td>
                <td>${r.category}</td>
                <td>${r.note}</td>
                <td class="text-center">${r.status}</td>
                <td class="text-center">
                  <button class="mini-link-btn" onclick="openRecordModal('care', ${i})">✏️ แก้ไข</button>
                  <button class="mini-danger-btn" onclick="deleteSystemRecord('care', ${i})">ลบ</button>
                </td>
              </tr>
            `).join('') || '<tr><td colspan="6" class="text-center">ไม่พบข้อมูล</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  } else if (activeSystemTab === 'plc') {
    const list = (records.plc || []).map((r, i) => ({ r, i }))
      .filter(({ r }) => !q || JSON.stringify(r).toLowerCase().includes(q));
    workspace.innerHTML = `
      <div class="section-head">
        <div>
          <span class="eyebrow">PROFESSIONAL LEARNING COMMUNITY</span>
          <h2>💡 ระบบงาน PLC</h2>
        </div>
        <button class="blue-btn" onclick="openRecordModal('plc')">+ บันทึกวงรอบ PLC</button>
      </div>
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>กลุ่ม PLC / ผู้เข้าร่วม</th>
              <th>ประเด็น / ปัญหาการเรียนรู้</th>
              <th>วงรอบ / กระบวนการ</th>
              <th>ผลลัพธ์ / นวัตกรรม</th>
              <th class="text-center">สถานะ</th>
              <th class="text-center">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(({ r, i }) => `
              <tr>
                <td><strong>${r.group}</strong></td>
                <td>${r.topic}</td>
                <td>${r.cycle}</td>
                <td>${r.outcome}</td>
                <td class="text-center">${r.status}</td>
                <td class="text-center">
                  <button class="mini-link-btn" onclick="openRecordModal('plc', ${i})">✏️ แก้ไข</button>
                  <button class="mini-danger-btn" onclick="deleteSystemRecord('plc', ${i})">ลบ</button>
                </td>
              </tr>
            `).join('') || '<tr><td colspan="6" class="text-center">ไม่พบข้อมูล</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  } else if (activeSystemTab === 'accident') {
    const list = (records.accident || []).map((r, i) => ({ r, i }))
      .filter(({ r }) => !q || JSON.stringify(r).toLowerCase().includes(q));
    workspace.innerHTML = `
      <div class="section-head">
        <div>
          <span class="eyebrow">SCHOOL ACCIDENT & SAFETY REPORT</span>
          <h2>🩺 รายงานอุบัติเหตุและภัยอันตรายในสถานศึกษา</h2>
        </div>
        <button class="blue-btn" onclick="openRecordModal('accident')">+ แจ้งรายงานอุบัติเหตุ / ภัยอันตราย</button>
      </div>
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>ประเภทของภัยอันตราย</th>
              <th>เหตุของภัย</th>
              <th>วันที่เกิดเหตุ</th>
              <th>สถานที่เกิดเหตุ</th>
              <th>รายละเอียดเหตุการณ์</th>
              <th>การปฐมพยาบาล / การดูแล</th>
              <th class="text-center">ติดตามอาการ</th>
              <th class="text-center">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(({ r, i }) => `
              <tr>
                <td><strong>${r.hazardType || '-'}</strong></td>
                <td>${r.hazardCause || '-'}</td>
                <td>${r.date}</td>
                <td>${r.location}</td>
                <td>${r.detail}</td>
                <td>${r.firstAid}</td>
                <td class="text-center">${r.status}</td>
                <td class="text-center">
                  <div style="display:flex; justify-content:center; gap:0.35rem; flex-wrap:wrap;">
                    <button class="mini-link-btn" onclick="openRecordModal('accident', ${i})">✏️ แก้ไข</button>
                    <button class="mini-danger-btn" onclick="deleteSystemRecord('accident', ${i})">ลบ</button>
                  </div>
                </td>
              </tr>
            `).join('') || '<tr><td colspan="8" class="text-center">ไม่พบข้อมูล</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  } else if (activeSystemTab === 'qa') {
    const list = (records.qa || []).map((r, i) => ({ r, i }))
      .filter(({ r }) => !q || JSON.stringify(r).toLowerCase().includes(q));
    workspace.innerHTML = `
      <div class="section-head">
        <div>
          <span class="eyebrow">INTERNAL QUALITY ASSURANCE</span>
          <h2>🏅 งานประกันคุณภาพ</h2>
        </div>
        <button class="blue-btn" onclick="openRecordModal('qa')">+ เพิ่มรายการประกันคุณภาพ</button>
      </div>
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>มาตรฐานการศึกษา</th>
              <th>ประเด็นพิจารณา / ตัวชี้วัด</th>
              <th>หลักฐาน / ร่องรอย</th>
              <th class="text-center">ความพร้อม</th>
              <th class="text-center">สถานะ</th>
              <th class="text-center">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(({ r, i }) => `
              <tr>
                <td><strong>${r.standard}</strong></td>
                <td>${r.indicator}</td>
                <td>${r.evidence}</td>
                <td class="text-center"><strong>${r.progress}%</strong></td>
                <td class="text-center">${r.status}</td>
                <td class="text-center">
                  <button class="mini-link-btn" onclick="openRecordModal('qa', ${i})">✏️ แก้ไข</button>
                  <button class="mini-danger-btn" onclick="deleteSystemRecord('qa', ${i})">ลบ</button>
                </td>
              </tr>
            `).join('') || '<tr><td colspan="6" class="text-center">ไม่พบข้อมูล</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  }
}

function syncProgressInputs(source, val) {
  const num = Math.min(100, Math.max(0, Number(val) || 0));
  const rangeEl = document.getElementById('progressRangeInput');
  const numEl = document.getElementById('progressNumberInput');
  const statusEl = document.getElementById('projectStatusSelect');
  if (rangeEl && source !== 'range') rangeEl.value = num;
  if (numEl && source !== 'number') numEl.value = num;
  if (statusEl) {
    if (num >= 100) statusEl.value = 'เสร็จสิ้นโครงการ';
    else if (num > 0 && statusEl.value === 'ยังไม่เริ่มดำเนินการ') statusEl.value = 'กำลังดำเนินการ';
  }
}

const hazardCausesMap = {
  "1. ภัยที่เกิดจากความรุนแรงของมนุษย์(Violence)": [
    "1.1 การทะเลาะวิวาทหรือทำร้ายร่างกาย",
    "1.2 การล่อลวงหรือลักพาตัว",
    "1.3 การล่วงละเมิดทางเพศหรือการคุกคามทางเพศ"
  ],
  "2. ภัยที่เกิดจากอุบัติเหตุ(Accident)": [
    "2.1 อุบัติเหตุจากยานพาหนะและการเดินทาง",
    "2.2 อัคคีภัย(ไฟไหม้)",
    "2.3 อุทกภัย(น้ำท่วม)",
    "2.4 วาตภัย(พายุ)",
    "2.5 ภัยจากอาคารเรียน สิ่งก่อสร้างหรืออุปกรณ์ชำรุด"
  ],
  "3. ภัยที่เกิดจากการถูกละเมิดสิทธิ์(Right)": [
    "3.1 การถูกทอดทิ้ง",
    "3.2 การไม่ได้รับความเป็นธรรมหรือถูกกลั่นแกล้งรังแก (Bullying)"
  ],
  "4. ภัยที่เกิดจากผลกระทบต่อสุขภาวะทางกายและจิตใจ": [
    "4.1 การติดเกมหรือสื่อออนไลน์",
    "4.2 ปัญหายาเสพติด",
    "4.3 โรคระบาดหรือปัญหาสุขภาพจิต"
  ]
};

function updateHazardCauseOptions(selectedType, selectedCause = "") {
  const causeSelect = document.getElementById('hazardCauseSelect');
  if (!causeSelect) return;
  const causes = hazardCausesMap[selectedType] || [];
  let optionsHtml = causes.map(c => `<option value="${c.replace(/"/g, '&quot;')}" ${c === selectedCause ? 'selected' : ''}>${c}</option>`).join('');
  if (selectedCause && !causes.includes(selectedCause)) {
    optionsHtml += `<option value="${selectedCause.replace(/"/g, '&quot;')}" selected>${selectedCause}</option>`;
  }
  causeSelect.innerHTML = optionsHtml || '<option value="">-- เลือกเหตุของภัย --</option>';
}

function openRecordModal(type, editIndex = -1) {
  const modal = document.getElementById('addRecordModal');
  const fieldsContainer = document.getElementById('dynamicRecordFields');
  if (!modal || !fieldsContainer) return;

  const records = getSystemsRecords();
  const isEdit = editIndex >= 0 && records[type] && records[type][editIndex];
  const item = isEdit ? records[type][editIndex] : {};

  document.getElementById('recordTypeInput').value = type;
  const editIndexField = document.getElementById('recordEditIndexInput');
  if (editIndexField) editIndexField.value = isEdit ? editIndex : -1;

  if (type === 'projects') {
    const pct = item.progress !== undefined ? Number(item.progress) : 50;
    const statusVal = item.status || 'กำลังดำเนินการ';
    document.getElementById('recordModalTitle').textContent = isEdit
      ? '✏️ แก้ไขข้อมูลและความก้าวหน้าโครงการ'
      : '+ เพิ่มรายการติดตามโครงการ';
    fieldsContainer.innerHTML = `
      <div class="form-group">
        <label>ชื่อโครงการ</label>
        <input type="text" name="name" required value="${(item.name || '').replace(/"/g, '&quot;')}" placeholder="เช่น โครงการโรงเรียนคุณธรรม">
      </div>
      <div class="form-group">
        <label>ผู้รับผิดชอบ</label>
        <input type="text" name="lead" required value="${(item.lead || '').replace(/"/g, '&quot;')}" placeholder="เช่น กลุ่มบริหารงานวิชาการ">
      </div>
      <div class="form-group">
        <label>งบประมาณ (บาท)</label>
        <input type="text" name="budget" required value="${(item.budget || '').replace(/"/g, '&quot;')}" placeholder="เช่น 10,000">
      </div>
      <div class="form-group">
        <label>ความก้าวหน้าโครงการ (0 - 100%)</label>
        <div class="range-row">
          <input type="range" id="progressRangeInput" min="0" max="100" step="5" value="${pct}" oninput="syncProgressInputs('range', this.value)">
          <input type="number" id="progressNumberInput" name="progress" min="0" max="100" value="${pct}" required style="width: 85px; text-align: center; font-weight: 700;" oninput="syncProgressInputs('number', this.value)">
          <span style="font-weight: 700;">%</span>
        </div>
      </div>
      <div class="form-group">
        <label>สถานะการดำเนินงาน</label>
        <select name="status" id="projectStatusSelect">
          <option value="ยังไม่เริ่มดำเนินการ" ${statusVal === 'ยังไม่เริ่มดำเนินการ' ? 'selected' : ''}>ยังไม่เริ่มดำเนินการ</option>
          <option value="กำลังดำเนินการ" ${statusVal === 'กำลังดำเนินการ' ? 'selected' : ''}>กำลังดำเนินการ</option>
          <option value="ใกล้เสร็จสมบูรณ์" ${statusVal === 'ใกล้เสร็จสมบูรณ์' ? 'selected' : ''}>ใกล้เสร็จสมบูรณ์</option>
          <option value="เสร็จสิ้นโครงการ" ${statusVal === 'เสร็จสิ้นโครงการ' ? 'selected' : ''}>เสร็จสิ้นโครงการ</option>
          <option value="ชะลอ/ปรับแผน" ${statusVal === 'ชะลอ/ปรับแผน' ? 'selected' : ''}>ชะลอ/ปรับแผน</option>
        </select>
      </div>
    `;
  } else if (type === 'care') {
    document.getElementById('recordModalTitle').textContent = isEdit ? '✏️ แก้ไขข้อมูลดูแลช่วยเหลือนักเรียน' : '+ บันทึกการดูแลช่วยเหลือนักเรียน';
    fieldsContainer.innerHTML = `
      <div class="form-group"><label>ชื่อ-สกุล นักเรียน</label><input type="text" name="student" required value="${(item.student || '').replace(/"/g, '&quot;')}"></div>
      <div class="form-group"><label>ระดับชั้น</label><input type="text" name="level" required value="${(item.level || '').replace(/"/g, '&quot;')}" placeholder="เช่น ประถมศึกษาปีที่ 3/1"></div>
      <div class="form-group"><label>ประเภทการดูแล</label><input type="text" name="category" required value="${(item.category || '').replace(/"/g, '&quot;')}" placeholder="เช่น เยี่ยมบ้าน / ทุนการศึกษา / สุขภาพ"></div>
      <div class="form-group"><label>รายละเอียดการดูแลช่วยเหลือ</label><input type="text" name="note" required value="${(item.note || '').replace(/"/g, '&quot;')}"></div>
      <div class="form-group"><label>สถานะ</label><input type="text" name="status" value="${(item.status || 'กำลังติดตาม').replace(/"/g, '&quot;')}" required></div>
    `;
  } else if (type === 'plc') {
    document.getElementById('recordModalTitle').textContent = isEdit ? '✏️ แก้ไขบันทึกวงรอบงาน PLC' : '+ บันทึกวงรอบงาน PLC';
    fieldsContainer.innerHTML = `
      <div class="form-group"><label>กลุ่ม PLC / ผู้เข้าร่วม</label><input type="text" name="group" required value="${(item.group || '').replace(/"/g, '&quot;')}"></div>
      <div class="form-group"><label>ประเด็น / ปัญหาการเรียนรู้</label><input type="text" name="topic" required value="${(item.topic || '').replace(/"/g, '&quot;')}"></div>
      <div class="form-group"><label>วงรอบ / กระบวนการ</label><input type="text" name="cycle" value="${(item.cycle || 'วงรอบที่ 1 (PAOR)').replace(/"/g, '&quot;')}" required></div>
      <div class="form-group"><label>ผลลัพธ์ / นวัตกรรม</label><input type="text" name="outcome" required value="${(item.outcome || '').replace(/"/g, '&quot;')}"></div>
      <div class="form-group"><label>สถานะ</label><input type="text" name="status" value="${(item.status || 'บันทึกแล้ว').replace(/"/g, '&quot;')}" required></div>
    `;
  } else if (type === 'accident') {
    const hazardTypes = Object.keys(hazardCausesMap);
    const currentType = item.hazardType && hazardTypes.includes(item.hazardType) ? item.hazardType : hazardTypes[0];
    const currentCause = item.hazardCause || '';
    document.getElementById('recordModalTitle').textContent = isEdit ? '✏️ แก้ไขรายงานอุบัติเหตุและภัยอันตราย' : '+ แจ้งรายงานอุบัติเหตุและภัยอันตราย';
    fieldsContainer.innerHTML = `
      <div class="form-group">
        <label>ประเภทของภัยอันตราย</label>
        <select name="hazardType" id="hazardTypeSelect" required onchange="updateHazardCauseOptions(this.value)">
          ${hazardTypes.map(t => `<option value="${t.replace(/"/g, '&quot;')}" ${t === currentType ? 'selected' : ''}>${t}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label>เหตุของภัย</label>
        <select name="hazardCause" id="hazardCauseSelect" required></select>
      </div>
      <div class="form-group"><label>วันที่เกิดเหตุ</label><input type="date" name="date" required value="${item.date || ''}"></div>
      <div class="form-group"><label>สถานที่เกิดเหตุ</label><input type="text" name="location" required value="${(item.location || '').replace(/"/g, '&quot;')}" placeholder="เช่น สนามกีฬา / อาคารเรียน"></div>
      <div class="form-group"><label>รายละเอียดเหตุการณ์</label><input type="text" name="detail" required value="${(item.detail || '').replace(/"/g, '&quot;')}"></div>
      <div class="form-group"><label>การปฐมพยาบาล / การดูแล</label><input type="text" name="firstAid" required value="${(item.firstAid || '').replace(/"/g, '&quot;')}"></div>
      <div class="form-group"><label>ติดตามอาการ</label><input type="text" name="status" value="${(item.status || 'ติดตามอาการ').replace(/"/g, '&quot;')}" required></div>
    `;
    updateHazardCauseOptions(currentType, currentCause);
  } else if (type === 'qa') {
    document.getElementById('recordModalTitle').textContent = isEdit ? '✏️ แก้ไขรายการงานประกันคุณภาพ' : '+ เพิ่มรายการงานประกันคุณภาพ';
    fieldsContainer.innerHTML = `
      <div class="form-group"><label>มาตรฐานการศึกษา</label><input type="text" name="standard" required value="${(item.standard || '').replace(/"/g, '&quot;')}" placeholder="เช่น มาตรฐานที่ 1 คุณภาพของผู้เรียน"></div>
      <div class="form-group"><label>ประเด็นพิจารณา / ตัวชี้วัด</label><input type="text" name="indicator" required value="${(item.indicator || '').replace(/"/g, '&quot;')}"></div>
      <div class="form-group"><label>หลักฐาน / ร่องรอย</label><input type="text" name="evidence" required value="${(item.evidence || '').replace(/"/g, '&quot;')}"></div>
      <div class="form-group"><label>ความพร้อม (%)</label><input type="number" name="progress" min="0" max="100" value="${item.progress !== undefined ? item.progress : 80}" required></div>
      <div class="form-group"><label>สถานะ</label><input type="text" name="status" value="${(item.status || 'รวบรวมหลักฐาน').replace(/"/g, '&quot;')}" required></div>
    `;
  }

  modal.classList.add('open');
}

function openQuickProgressModal(projectIndex) {
  const modal = document.getElementById('quickProgressModal');
  if (!modal) {
    openRecordModal('projects', projectIndex);
    return;
  }
  const records = getSystemsRecords();
  const proj = (records.projects || [])[projectIndex];
  if (!proj) return;

  document.getElementById('qpProjectIndex').value = projectIndex;
  document.getElementById('qpProjectName').textContent = proj.name;
  const pct = Number(proj.progress) || 0;
  document.getElementById('qpRangeInput').value = pct;
  document.getElementById('qpNumberInput').value = pct;
  document.getElementById('qpStatusSelect').value = proj.status || 'กำลังดำเนินการ';
  modal.classList.add('open');
}

function closeQuickProgressModal() {
  const modal = document.getElementById('quickProgressModal');
  if (modal) modal.classList.remove('open');
}

function syncQuickProgress(source, val) {
  const num = Math.min(100, Math.max(0, Number(val) || 0));
  if (source !== 'range') document.getElementById('qpRangeInput').value = num;
  if (source !== 'number') document.getElementById('qpNumberInput').value = num;
  const statusEl = document.getElementById('qpStatusSelect');
  if (num >= 100) statusEl.value = 'เสร็จสิ้นโครงการ';
  else if (num > 0 && statusEl.value === 'ยังไม่เริ่มดำเนินการ') statusEl.value = 'กำลังดำเนินการ';
}

function saveQuickProgress(event) {
  event.preventDefault();
  const idx = Number(document.getElementById('qpProjectIndex').value);
  const pct = Math.min(100, Math.max(0, Number(document.getElementById('qpNumberInput').value) || 0));
  const status = document.getElementById('qpStatusSelect').value;

  const records = getSystemsRecords();
  if (!records.projects || !records.projects[idx]) return;

  records.projects[idx].progress = pct;
  records.projects[idx].status = status;
  saveSystemsRecords(records);

  closeQuickProgressModal();
  renderSystemWorkspace();
  renderDashboard();
  showNotice(`อัปเดตความก้าวหน้า "${records.projects[idx].name}" เป็น ${pct}% เรียบร้อยแล้ว`);
}

function closeAddRecordModal() {
  const modal = document.getElementById('addRecordModal');
  if (modal) modal.classList.remove('open');
}

function saveNewSystemRecord(event) {
  event.preventDefault();
  const type = document.getElementById('recordTypeInput').value;
  const editIndexField = document.getElementById('recordEditIndexInput');
  const editIndex = editIndexField ? Number(editIndexField.value) : -1;

  const formData = new FormData(event.target);
  const entry = {};
  for (const [k, v] of formData.entries()) {
    entry[k] = v;
  }

  const records = getSystemsRecords();
  if (!records[type]) records[type] = [];

  if (editIndex >= 0 && records[type][editIndex]) {
    records[type][editIndex] = entry;
    showNotice("อัปเดตแก้ไขข้อมูลเรียบร้อยแล้ว");
  } else {
    records[type].unshift(entry);
    showNotice("บันทึกข้อมูลเข้าระบบเรียบร้อยแล้ว");
  }

  saveSystemsRecords(records);
  closeAddRecordModal();
  renderSystemWorkspace();
  renderDashboard();
}

function deleteSystemRecord(type, index) {
  if (!confirm("ต้องการลบรายการนี้ใช่หรือไม่?")) return;
  const records = getSystemsRecords();
  if (!records[type]) return;
  records[type].splice(index, 1);
  saveSystemsRecords(records);
  renderSystemWorkspace();
  renderDashboard();
  showNotice("ลบรายการเรียบร้อยแล้ว");
}

document.addEventListener('DOMContentLoaded', () => {
  renderDashboard();
  renderAttendanceChart();
  renderSystemsGrid();
  renderStudentsTable();
  renderTeachers30Grid();
  initSystemsPage();
});


const NEWS_STORAGE_KEY = "bbd_news_portal_v1";

const DEFAULT_NEWS_DATA = {
  pr: [
    {
      title: "ประกาศเปิดใช้งานระบบสารสนเทศโรงเรียน",
      date: "24 ธันวาคม 2569",
      detail: "ครูและบุคลากรสามารถรายงานผลโครงการ เยี่ยมบ้าน PLC และประกันคุณภาพผ่านเมนูระบบรายงานออนไลน์"
    },
    {
      title: "กำหนดการประชุมผู้ปกครองและเยี่ยมบ้านนักเรียน",
      date: "ภาคเรียนที่ 2 ปีการศึกษา 2569",
      detail: "นัดหมายเยี่ยมบ้านนักเรียนรายบุคคลและชี้แจงแนวทางการดูแลช่วยเหลือนักเรียนร่วมกับผู้ปกครอง"
    },
    {
      title: "การยกระดับโรงเรียนคุณธรรม สพฐ.",
      date: "ปีการศึกษา 2569",
      detail: "ส่งเสริมคุณธรรมอัตลักษณ์ มีวินัย ความรับผิดชอบ และจิตอาสาอย่างต่อเนื่อง"
    }
  ],
  activity: [
    {
      icon: "🌱",
      title: "กิจกรรมโครงงานเกษตรอินทรีย์และเศรษฐกิจพอเพียง",
      date: "ธันวาคม 2569",
      detail: "นักเรียนร่วมกันดูแลแปลงเกษตรอินทรีย์และบันทึกผลการเจริญเติบโต"
    },
    {
      icon: "🛠️",
      title: "ชุมนุมกิจกรรมโครงงานอาชีพและงานช่างพื้นฐาน",
      date: "ธันวาคม 2569",
      detail: "ฝึกทักษะงานช่างเบื้องต้นและการทำงานร่วมกันเป็นทีม"
    },
    {
      icon: "⚽",
      title: "ชุมนุมนักกีฬาน้อยและส่งเสริมสุขภาพผู้เรียน",
      date: "ธันวาคม 2569",
      detail: "กิจกรรมออกกำลังกายและแข่งขันกีฬาเชื่อมความสามัคคี"
    },
    {
      icon: "🤝",
      title: "กิจกรรมเยี่ยมบ้านนักเรียนและดูแลช่วยเหลือรายบุคคล",
      date: "ธันวาคม 2569",
      detail: "ลงพื้นที่เยี่ยมบ้านนักเรียนเพื่อประสานความร่วมมือกับครอบครัว"
    }
  ],
  awards: [
    {
      title: "โครงการโรงเรียนคุณธรรม สพฐ.",
      badge: "ระดับ 2 ดาว",
      detail: "ผ่านการประเมินโครงการโรงเรียนคุณธรรม สพฐ. ระดับ 2 ดาว"
    },
    {
      title: "สถานศึกษาพอเพียง",
      badge: "ดีเด่น",
      detail: "ขับเคลื่อนหลักปรัชญาของเศรษฐกิจพอเพียงสู่สถานศึกษาในพื้นที่จังหวัดชายแดนภาคใต้"
    },
    {
      title: "การพัฒนาระบบบริหารจัดการสารสนเทศ",
      badge: "นวัตกรรมโรงเรียน",
      detail: "บูรณาการระบบฐานข้อมูลออนไลน์เพื่อการบริหารงาน 4 ฝ่าย"
    }
  ]
};

function getNewsPortalData() {
  try {
    const raw = localStorage.getItem(NEWS_STORAGE_KEY);
    if (!raw) return JSON.parse(JSON.stringify(DEFAULT_NEWS_DATA));
    const parsed = JSON.parse(raw);
    return {
      pr: Array.isArray(parsed.pr) ? parsed.pr : DEFAULT_NEWS_DATA.pr,
      activity: Array.isArray(parsed.activity) ? parsed.activity : DEFAULT_NEWS_DATA.activity,
      awards: Array.isArray(parsed.awards) ? parsed.awards : DEFAULT_NEWS_DATA.awards
    };
  } catch (e) {
    return JSON.parse(JSON.stringify(DEFAULT_NEWS_DATA));
  }
}

function saveNewsPortalData(data) {
  localStorage.setItem(NEWS_STORAGE_KEY, JSON.stringify(data));
}

let activeNewsCategory = "pr";
let editingNewsIndex = -1;

function renderNewsCategoryList(category) {
  const container = document.getElementById("newsDynamicList");
  if (!container) return;
  const data = getNewsPortalData();
  const list = data[category] || [];

  if (list.length === 0) {
    container.innerHTML = '<div class="info-box"><p style="color:var(--text-muted);">ยังไม่มีรายการข้อมูล กดปุ่ม "+ เพิ่ม/แก้ไขข้อมูล" เพื่อเพิ่มรายการใหม่ครับ</p></div>';
    return;
  }

  if (category === "activity") {
    container.innerHTML = '<div class="gallery-grid">' + list.map((item, idx) => `
      <div class="gallery-item">
        <div class="gallery-thumb">${item.icon || "📸"}</div>
        <div class="gallery-caption">
          <div>${item.title}</div>
          <small style="display:block; color:var(--text-muted); font-weight:400; margin-top:0.25rem;">${item.date || ""}</small>
          <p style="font-size:0.82rem; color:var(--text-muted); font-weight:400; margin-top:0.35rem;">${item.detail || ""}</p>
          <div class="staff-actions" style="margin-top:0.65rem;">
            <button type="button" class="mini-link-btn" onclick="openNewsModal('activity', ${idx})">แก้ไข</button>
            <button type="button" class="mini-danger-btn" onclick="deleteNewsItem('activity', ${idx})">ลบ</button>
          </div>
        </div>
      </div>
    `).join("") + '</div>';
    return;
  }

  container.innerHTML = '<div class="info-box" style="margin-top:1.25rem;"><ul>' + list.map((item, idx) => `
    <li style="display:flex; justify-content:space-between; align-items:flex-start; gap:1rem; flex-wrap:wrap;">
      <div style="flex:1; min-width:220px;">
        <strong>${item.title}</strong>
        ${item.badge ? `<span class="status" style="margin-left:0.5rem; font-size:0.78rem;">${item.badge}</span>` : ""}
        ${item.date ? `<div style="font-size:0.82rem; color:var(--primary); margin-top:0.15rem;">${item.date}</div>` : ""}
        <div style="color:var(--text-muted); font-size:0.9rem; margin-top:0.2rem;">${item.detail || ""}</div>
      </div>
      <div style="display:flex; gap:0.4rem;">
        <button type="button" class="mini-link-btn" onclick="openNewsModal('${category}', ${idx})">แก้ไข</button>
        <button type="button" class="mini-danger-btn" onclick="deleteNewsItem('${category}', ${idx})">ลบ</button>
      </div>
    </li>
  `).join("") + '</ul></div>';
}

function openNewsModal(category, index = -1) {
  activeNewsCategory = category;
  editingNewsIndex = index;
  const data = getNewsPortalData();
  const item = index >= 0 ? data[category][index] : { title: "", date: formatThaiDateToday(), badge: "", icon: "📸", detail: "" };

  document.getElementById("newsModalTitle").textContent = index >= 0 ? "แก้ไขข้อมูล" : "+ เพิ่ม/แก้ไขข้อมูล";
  document.getElementById("newsTitleInput").value = item.title || "";
  document.getElementById("newsMetaInput").value = (category === "awards" ? item.badge : item.date) || "";
  document.getElementById("newsDetailInput").value = item.detail || "";

  const iconGroup = document.getElementById("newsIconGroup");
  if (iconGroup) {
    iconGroup.style.display = category === "activity" ? "block" : "none";
    document.getElementById("newsIconInput").value = item.icon || "📸";
  }

  const metaLabel = document.getElementById("newsMetaLabel");
  if (metaLabel) {
    metaLabel.textContent = category === "awards" ? "ระดับรางวัล / เกียรติบัตร" : "วันที่ / ช่วงเวลา";
  }

  document.getElementById("newsModal").classList.add("open");
}

function closeNewsModal() {
  document.getElementById("newsModal").classList.remove("open");
}

function saveNewsItem(event) {
  event.preventDefault();
  const title = document.getElementById("newsTitleInput").value.trim();
  const meta = document.getElementById("newsMetaInput").value.trim();
  const detail = document.getElementById("newsDetailInput").value.trim();
  const icon = (document.getElementById("newsIconInput")?.value || "📸").trim() || "📸";
  if (!title) return;

  const data = getNewsPortalData();
  const payload = activeNewsCategory === "awards"
    ? { title, badge: meta, detail }
    : activeNewsCategory === "activity"
      ? { icon, title, date: meta, detail }
      : { title, date: meta, detail };

  if (editingNewsIndex >= 0) {
    data[activeNewsCategory][editingNewsIndex] = payload;
  } else {
    data[activeNewsCategory].unshift(payload);
  }
  saveNewsPortalData(data);
  closeNewsModal();
  renderNewsCategoryList(activeNewsCategory);
  if (typeof showNotice === "function") showNotice("บันทึกข้อมูลเรียบร้อยแล้ว");
}

function deleteNewsItem(category, index) {
  if (!confirm("ต้องการลบรายการนี้ใช่หรือไม่?")) return;
  const data = getNewsPortalData();
  data[category].splice(index, 1);
  saveNewsPortalData(data);
  renderNewsCategoryList(category);
  if (typeof showNotice === "function") showNotice("ลบรายการเรียบร้อยแล้ว");
}

document.addEventListener("DOMContentLoaded", () => {
  const cat = document.body.dataset.newsCategory;
  if (cat) {
    activeNewsCategory = cat;
    renderNewsCategoryList(cat);
  }
});


(function installCloudStorageHook() {
  const origSetItem = localStorage.setItem.bind(localStorage);
  const trackedKeys = new Set([
    "bbd_students_v1",
    "bbd_system_links_v1",
    "bbd_teachers_30_v1",
    "bbd_projects_v1",
    "bbd_care_v1",
    "bbd_plc_v1",
    "bbd_accident_v1",
    "bbd_qa_v1",
    "bbd_news_portal_v1"
  ]);

  localStorage.setItem = function(key, val) {
    origSetItem(key, val);
    if (trackedKeys.has(key) && typeof pushStoreKeyToCloud === "function") {
      try {
        pushStoreKeyToCloud(key, JSON.parse(val));
      } catch (e) {
        pushStoreKeyToCloud(key, val);
      }
    }
  };
})();
