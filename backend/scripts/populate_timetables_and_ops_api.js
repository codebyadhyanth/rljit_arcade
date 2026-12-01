import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pool from '../src/config/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(BACKEND_DIR, '..');
const CREDENTIALS_DIR = path.join(ROOT_DIR, 'credentials');
const API_BASE = 'http://127.0.0.1:5000/api/v1';

// Period schedule: Mon-Sat (1..6), 6 periods/day (09:00-16:00)
const PERIODS = [
  { period_no: 1, start_time: '09:00', end_time: '10:00' },
  { period_no: 2, start_time: '10:00', end_time: '11:00' },
  { period_no: 3, start_time: '11:15', end_time: '12:15' },
  { period_no: 4, start_time: '12:15', end_time: '13:15' },
  { period_no: 5, start_time: '14:00', end_time: '15:00' },
  { period_no: 6, start_time: '15:00', end_time: '16:00' },
];

const DEPT_SUBJECTS = {
  ALLIED_SCIENCE: [
    ['BMATS101', 'Engineering Mathematics-I'],
    ['BPHYS102', 'Applied Physics for Engineers'],
    ['BCHES102', 'Engineering Chemistry'],
    ['BPOPS103', 'Principles of Programming using C'],
    ['BESCK104', 'Introduction to Civil & Mechanical Engg'],
    ['BENGK106', 'Communicative English'],
    ['BICOK107', 'Indian Constitution & Professional Ethics'],
    ['BIDTK158', 'Innovation & Design Thinking'],
  ],
  CSE: [
    ['BCS301', 'Mathematics for Computer Science'],
    ['BCS302', 'Digital Design & Computer Organization'],
    ['BCS303', 'Operating Systems'],
    ['BCS304', 'Data Structures & Applications'],
    ['BCS501', 'Software Engineering & Project Mgmt'],
    ['BCS502', 'Computer Networks'],
    ['BCS503', 'Theory of Computation'],
    ['BCS701', 'Internet of Things & Cloud Computing'],
  ],
  AIML: [
    ['BAI301', 'Discrete Mathematical Structures'],
    ['BAI302', 'Data Structures & Algorithms'],
    ['BAI303', 'Operating Systems & Linux'],
    ['BAI501', 'Machine Learning Foundations'],
    ['BAI502', 'Deep Learning & Neural Networks'],
    ['BAI503', 'Natural Language Processing'],
    ['BAI701', 'Generative AI & Reinforcement Learning'],
    ['BAI702', 'Computer Vision & Robotics'],
  ],
  DS: [
    ['BDS301', 'Probability & Statistics for Data Science'],
    ['BDS302', 'Data Structures & Python Programming'],
    ['BDS303', 'Database Management Systems'],
    ['BDS501', 'Data Mining & Warehousing'],
    ['BDS502', 'Big Data Analytics & Spark'],
    ['BDS503', 'Statistical Inference & Modeling'],
    ['BDS701', 'Scalable Data Pipelines'],
    ['BDS702', 'Business Intelligence & Visualization'],
  ],
  CYBER: [
    ['BCY301', 'Discrete Math & Cryptography'],
    ['BCY302', 'Computer Organization & Security'],
    ['BCY303', 'Data Structures & Secure Coding'],
    ['BCY501', 'Network Security & Firewalls'],
    ['BCY502', 'Ethical Hacking & Penetration Testing'],
    ['BCY503', 'Digital Forensics & Incident Response'],
    ['BCY701', 'Cloud & IoT Security'],
    ['BCY702', 'Malware Analysis & Threat Intel'],
  ],
  ECE: [
    ['BEC301', 'Engineering Math & Signals'],
    ['BEC302', 'Digital System Design using Verilog'],
    ['BEC303', 'Electronic Devices & Circuits'],
    ['BEC501', 'Microcontrollers & Embedded Systems'],
    ['BEC502', 'Digital Signal Processing'],
    ['BEC503', 'Analog & Digital Communication'],
    ['BEC701', 'VLSI Design & Verification'],
    ['BEC702', 'Wireless & 5G Networks'],
  ],
  ME: [
    ['BME301', 'Mechanics of Materials'],
    ['BME302', 'Basic & Applied Thermodynamics'],
    ['BME303', 'Manufacturing Processes'],
    ['BME501', 'Design of Machine Elements'],
    ['BME502', 'Fluid Mechanics & Turbomachines'],
    ['BME503', 'Heat & Mass Transfer'],
    ['BME701', 'Finite Element Analysis'],
    ['BME702', 'CAD/CAM & Industrial Automation'],
  ],
  MBA: [
    ['MBA101', 'Management & Organizational Behavior'],
    ['MBA102', 'Managerial Economics'],
    ['MBA103', 'Accounting for Managers'],
    ['MBA104', 'Business Statistics & Analytics'],
    ['MBA301', 'Strategic Management'],
    ['MBA302', 'Financial Derivatives & Risk Mgmt'],
    ['MBA303', 'Digital Marketing & Consumer Behavior'],
    ['MBA304', 'Operations & Supply Chain Mgmt'],
  ],
  MTECH: [
    ['MTC101', 'Advanced Algorithms & Complexity'],
    ['MTC102', 'Distributed Systems Architecture'],
    ['MTC103', 'Machine Learning Systems'],
    ['MTC104', 'Research Methodology & IPR'],
    ['MTC301', 'Cloud Native Microservices'],
    ['MTC302', 'High Performance Computing'],
    ['MTC303', 'Explainable AI & Ethics'],
    ['MTC304', 'Dissertation & Seminar'],
  ],
};

const ROOM_PREFIX = {
  ALLIED_SCIENCE: 'AB',
  CSE: 'CS',
  AIML: 'AI',
  DS: 'DS',
  CYBER: 'CY',
  ECE: 'EC',
  ME: 'ME',
  MBA: 'MB',
  MTECH: 'MT',
};

function parseCsvLine(line) {
  const result = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

async function readCsv(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const raw = await fsp.readFile(filePath, 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const vals = parseCsvLine(line);
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? '';
    });
    return obj;
  });
}

async function apiRequest(method, endpoint, body = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} ${method} ${endpoint}: ${data.error || text}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

async function loginUser(username, password) {
  const res = await apiRequest('POST', '/auth/login', { username, password });
  return { token: res.token, user: res.user };
}

function futureIsoDate(daysAhead) {
  const d = new Date(Date.now() + daysAhead * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

function pastIsoDate(daysAgo) {
  const d = new Date(Date.now() - daysAgo * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

function semFromSectionCode(dept, secCode) {
  const yearDigit = parseInt(String(secCode)[0], 10);
  if (Number.isNaN(yearDigit)) return 1;
  if (dept === 'ALLIED_SCIENCE') return 1;
  if (yearDigit === 1) return 1;
  if (yearDigit === 2) return 3;
  if (yearDigit === 3) return 5;
  if (yearDigit === 4) return 7;
  return 1;
}

function yearPrefixFromSem(sem) {
  if (sem <= 2) return 1;
  if (sem <= 4) return 2;
  if (sem <= 6) return 3;
  return 4;
}

async function main() {
  const summary = {
    authenticated: {
      hods: 0,
      classCoordinators: 0,
      faculty: 0,
      admins: {},
      students: 0,
    },
    timetables: {
      skipped: false,
      sectionsTotal: 0,
      slotsCreated: 0,
      hodSectionsCreated: 0,
      hodSlotsCreated: 0,
      ccSectionsCreated: 0,
      ccSlotsCreated: 0,
      ccEditCount: 0,
      hodEditCount: 0,
      swapCount: 0,
    },
    venues: { skipped: false, created: 0 },
    bookings: { skipped: false, created: 0, reviewsExecuted: 0, coordinatorResponses: 0 },
    attendance: { skipped: false, recordsCreated: 0 },
    cie: { skipped: false, recordsCreated: 0 },
    placements: { skipped: false, drivesCreated: 0, applicationsSubmitted: 0 },
    finance: { skipped: false, recordsCreated: 0, paymentsRecorded: 0 },
  };

  // 1. Check table counts (read-only audit)
  const tables = [
    'timetable_slots',
    'venues',
    'venue_bookings',
    'attendance_records',
    'cie_marks',
    'placement_drives',
    'finance_records',
  ];
  const counts = {};
  for (const t of tables) {
    const r = await pool.query(`SELECT COUNT(*)::int AS c FROM ${t}`);
    counts[t] = r.rows[0].c;
  }
  console.log('Initial table counts:', counts);

  // 2. Load credentials & authenticate real roles
  const adminRows = await readCsv(path.join(CREDENTIALS_DIR, 'ADMIN_PORTALS', 'admin_credentials.csv'));
  const hodRows = await readCsv(path.join(CREDENTIALS_DIR, 'ADMIN_PORTALS', 'all_hods.csv'));

  const adminSessions = {};
  const wantedAdmins = ['ADM', 'ACC', 'PLC', 'SPT', 'MGT', 'PRN', 'EXM'];
  for (const code of wantedAdmins) {
    const row = adminRows.find((r) => r.assignedSection === code || r.classification_or_entryType === code);
    if (row) {
      adminSessions[code] = await loginUser(row.username, row.temporaryPassword);
      summary.authenticated.admins[code] = row.username;
    }
  }
  const superRow = adminRows.find((r) => r.adminTier === 'SUPER_ADMIN');
  if (superRow) {
    adminSessions.SUPER = await loginUser(superRow.username, superRow.temporaryPassword);
  }

  // Authenticate HODs
  const hodSessions = {};
  for (const h of hodRows) {
    if (!h.department || !h.username) continue;
    hodSessions[h.department] = await loginUser(h.username, h.temporaryPassword);
    summary.authenticated.hods += 1;
  }

  // Authenticate Class Coordinators across all departments
  const ccSessions = new Map(); // key: `${dept}:${assignedSection}` -> { token, user, row }
  const deptEntries = await fsp.readdir(CREDENTIALS_DIR, { withFileTypes: true });
  const deptDirs = deptEntries
    .filter((d) => d.isDirectory() && d.name !== 'ADMIN_PORTALS')
    .map((d) => d.name);

  for (const dept of deptDirs) {
    const ccRows = await readCsv(path.join(CREDENTIALS_DIR, dept, 'class_coordinator_credentials.csv'));
    for (const cc of ccRows) {
      if (!cc.username || !cc.assignedSection) continue;
      const session = await loginUser(cc.username, cc.temporaryPassword);
      ccSessions.set(`${dept}:${cc.assignedSection.toUpperCase()}`, { ...session, row: cc });
      summary.authenticated.classCoordinators += 1;
    }
  }

  // Authenticate 1 regular Faculty per major department (for swaps, bookings, attendance/CIE)
  const facultySessions = {};
  const majorDepts = ['ALLIED_SCIENCE', 'CSE', 'AIML', 'DS', 'CYBER', 'ECE', 'ME', 'MBA', 'MTECH'];
  for (const dept of majorDepts) {
    const facRows = await readCsv(path.join(CREDENTIALS_DIR, dept, 'faculty_credentials.csv'));
    const plainFac = facRows.find((f) => f.username && !String(f.subRoles).includes('HOD'));
    if (plainFac) {
      facultySessions[dept] = await loginUser(plainFac.username, plainFac.temporaryPassword);
      summary.authenticated.faculty += 1;
    }
  }

  // Authenticate sample Students using student_sync_log.json (READ-ONLY)
  const studentSessions = [];
  const syncLogPath = path.join(CREDENTIALS_DIR, 'student_sync_log.json');
  if (fs.existsSync(syncLogPath)) {
    const syncLog = JSON.parse(await fsp.readFile(syncLogPath, 'utf8'));
    const seenDepts = new Set();
    for (const item of syncLog) {
      if (seenDepts.has(item.department) && studentSessions.length >= 5) continue;
      try {
        const s = await loginUser(item.apiUsername, item.temporaryPassword);
        studentSessions.push(s);
        seenDepts.add(item.department);
        summary.authenticated.students += 1;
        if (studentSessions.length >= 6) break;
      } catch {
        // Skip if password changed
      }
    }
  }
  if (studentSessions.length === 0) {
    for (const dept of ['CSE', 'AIML', 'DS', 'CYBER', 'ECE', 'ME']) {
      const stuCsvPath = path.join(CREDENTIALS_DIR, dept, 'student_credentials.csv');
      if (!fs.existsSync(stuCsvPath)) continue;
      const stuRows = await readCsv(stuCsvPath);
      const sample = stuRows.find((r) => r.username && r.temporaryPassword);
      if (!sample) continue;
      try {
        const s = await loginUser(sample.username, sample.temporaryPassword);
        studentSessions.push(s);
        summary.authenticated.students += 1;
      } catch {
        // Skip if login fails
      }
    }
  }

  // Query active faculty UUIDs by department (read-only SELECT)
  const facRes = await pool.query(
    `SELECT id, username, department FROM users WHERE base_role = 'FACULTY' AND is_active = TRUE ORDER BY department, username`
  );
  const facultyByDept = {};
  for (const row of facRes.rows) {
    const d = row.department;
    if (!facultyByDept[d]) facultyByDept[d] = [];
    facultyByDept[d].push(row);
  }

  // Query student sections & sample students per department (read-only SELECT)
  const stuSecRes = await pool.query(
    `SELECT department, semester, section, COUNT(*)::int AS cnt FROM student GROUP BY 1,2,3 ORDER BY 1,2,3`
  );
  const sampleStudentsRes = await pool.query(
    `SELECT s.user_id, s.usn, s.department, s.semester, s.section, s.cgpa
     FROM student s
     JOIN users u ON u.id = s.user_id
     WHERE u.is_active = TRUE
     ORDER BY s.department, s.semester, s.section, s.usn`
  );
  const studentsByDept = {};
  for (const st of sampleStudentsRes.rows) {
    if (!studentsByDept[st.department]) studentsByDept[st.department] = [];
    studentsByDept[st.department].push(st);
  }

  // 3. Populate Complete Timetables for EVERY Section
  if (counts.timetable_slots === 0) {
    // Build unified section list from student table + class_coordinator_credentials.csv
    const sectionMap = new Map(); // key: `${dept}:${sem}:${secCode}` -> { dept, sem, secCode }
    for (const row of stuSecRes.rows) {
      if (!row.department || !row.semester || !row.section) continue;
      const yr = yearPrefixFromSem(row.semester);
      const secCode = `${yr}${row.section.toUpperCase()}`;
      sectionMap.set(`${row.department}:${row.semester}:${secCode}`, {
        dept: row.department,
        sem: row.semester,
        secCode,
      });
    }
    for (const [key] of ccSessions.entries()) {
      const [dept, secCode] = key.split(':');
      const sem = semFromSectionCode(dept, secCode);
      sectionMap.set(`${dept}:${sem}:${secCode}`, { dept, sem, secCode });
    }

    const allSections = [...sectionMap.values()].sort((a, b) =>
      `${a.dept}-${a.sem}-${a.secCode}`.localeCompare(`${b.dept}-${b.sem}-${b.secCode}`)
    );

    // Track faculty & room usage per (day, period) to guarantee ZERO double-booking conflicts
    const usedFacultySlot = new Map(); // `${day}-${period}` -> Set(facultyId)
    const usedRoomSlot = new Map(); // `${day}-${period}` -> Set(roomNo)
    const getSet = (map, k) => {
      if (!map.has(k)) map.set(k, new Set());
      return map.get(k);
    };

    const deptSectionIndex = {};
    let firstCcSlot = null;
    let firstHodSlot = null;
    let swapCandidateSlot = null;

    for (const secInfo of allSections) {
      const { dept, sem, secCode } = secInfo;
      deptSectionIndex[dept] = (deptSectionIndex[dept] || 0) + 1;
      const secIdx = deptSectionIndex[dept];

      const deptFacs = facultyByDept[dept] || facultyByDept.CSE || [];
      const subjects = DEPT_SUBJECTS[dept] || DEPT_SUBJECTS.CSE;
      const roomPrefix = ROOM_PREFIX[dept] || 'RM';

      const ccKey = `${dept}:${secCode}`;
      const ccSession = ccSessions.get(ccKey);
      const hodSession = hodSessions[dept];
      const useCc = Boolean(ccSession);
      const authToken = useCc ? ccSession.token : hodSession?.token || adminSessions.SUPER.token;

      const slots = [];
      for (let day = 1; day <= 6; day += 1) {
        for (let pIdx = 0; pIdx < PERIODS.length; pIdx += 1) {
          const period = PERIODS[pIdx];
          const slotKey = `${day}-${period.period_no}`;
          const facSet = getSet(usedFacultySlot, slotKey);
          const roomSet = getSet(usedRoomSlot, slotKey);

          // Pick a non-conflicting faculty from department
          let chosenFac = null;
          const startFacIdx = (secIdx * 3 + day + pIdx) % deptFacs.length;
          for (let offset = 0; offset < deptFacs.length; offset += 1) {
            const candidate = deptFacs[(startFacIdx + offset) % deptFacs.length];
            if (!facSet.has(candidate.id)) {
              chosenFac = candidate;
              facSet.add(candidate.id);
              break;
            }
          }
          if (!chosenFac) {
            // Fallback to cross-dept faculty if department pool exhausted
            const allFacs = Object.values(facultyByDept).flat();
            for (const candidate of allFacs) {
              if (!facSet.has(candidate.id)) {
                chosenFac = candidate;
                facSet.add(candidate.id);
                break;
              }
            }
          }

          // Pick a non-conflicting room
          let roomNo = null;
          for (let rNum = 101 + (secIdx % 10); rNum <= 199; rNum += 1) {
            const candRoom = `${roomPrefix}-${rNum}`;
            if (!roomSet.has(candRoom)) {
              roomNo = candRoom;
              roomSet.add(candRoom);
              break;
            }
          }

          const [subCode, subName] = subjects[(day + pIdx + secIdx) % subjects.length];
          slots.push({
            day_of_week: day,
            period_no: period.period_no,
            start_time: period.start_time,
            end_time: period.end_time,
            subject_code: subCode,
            subject_name: subName,
            faculty_id: chosenFac?.id || null,
            room_no: roomNo,
          });
        }
      }

      const resp = await apiRequest(
        'POST',
        '/timetable',
        { department: dept, semester: sem, section: secCode, slots },
        authToken
      );

      summary.timetables.sectionsTotal += 1;
      summary.timetables.slotsCreated += resp.count;
      if (useCc) {
        summary.timetables.ccSectionsCreated += 1;
        summary.timetables.ccSlotsCreated += resp.count;
        if (!firstCcSlot && resp.slots?.[0]) {
          firstCcSlot = { slot: resp.slots[0], token: ccSession.token };
        }
      } else {
        summary.timetables.hodSectionsCreated += 1;
        summary.timetables.hodSlotsCreated += resp.count;
        if (!firstHodSlot && resp.slots?.[0] && hodSession) {
          firstHodSlot = { slot: resp.slots[0], token: hodSession.token };
        }
      }

      if (!swapCandidateSlot && dept === 'CSE' && hodSession && resp.slots?.[1]) {
        swapCandidateSlot = { slot: resp.slots[1], dept, hodToken: hodSession.token };
      }
    }

    // Live RBAC Proof: 1 CC edit, 1 HOD edit, 1 faculty class swap
    if (firstCcSlot) {
      const s = firstCcSlot.slot;
      await apiRequest(
        'POST',
        '/timetable',
        {
          department: s.department,
          semester: s.semester,
          section: s.section,
          day_of_week: s.day_of_week,
          period_no: s.period_no,
          start_time: s.start_time,
          end_time: s.end_time,
          subject_code: s.subject_code,
          subject_name: `${s.subject_name} (CC Verified)`,
          faculty_id: s.faculty_id,
          room_no: s.room_no,
        },
        firstCcSlot.token
      );
      summary.timetables.ccEditCount += 1;
    }

    if (firstHodSlot) {
      const s = firstHodSlot.slot;
      await apiRequest(
        'POST',
        '/timetable',
        {
          department: s.department,
          semester: s.semester,
          section: s.section,
          day_of_week: s.day_of_week,
          period_no: s.period_no,
          start_time: s.start_time,
          end_time: s.end_time,
          subject_code: s.subject_code,
          subject_name: `${s.subject_name} (HOD Approved)`,
          faculty_id: s.faculty_id,
          room_no: s.room_no,
        },
        firstHodSlot.token
      );
      summary.timetables.hodEditCount += 1;
    }

    if (swapCandidateSlot) {
      const { slot: s, dept, hodToken } = swapCandidateSlot;
      const altFac = (facultyByDept[dept] || []).find((f) => f.id !== s.faculty_id);
      if (altFac) {
        await apiRequest(
          'PATCH',
          `/timetable/${s.id}/swap`,
          {
            action: 'REQUEST',
            swapped_faculty_id: altFac.id,
            swap_date: futureIsoDate(2),
          },
          hodToken
        );
        await apiRequest(
          'PATCH',
          `/timetable/${s.id}/swap`,
          { action: 'APPROVE' },
          hodToken
        );
        summary.timetables.swapCount += 1;
      }
    }
  } else {
    summary.timetables.skipped = true;
  }

  // 4. Populate Venues (Idempotent)
  let venueList = [];
  if (counts.venues <= 1) {
    const mgtToken = adminSessions.MGT?.token || adminSessions.SUPER.token;
    const venuesSeed = [
      {
        name: 'Sir M. Visvesvaraya Main Auditorium',
        code: 'VEN-AUD-01',
        type: 'AUDITORIUM',
        category: 'AUDITORIUM',
        building: 'Main Academic Block',
        floor: 'Ground Floor',
        capacity: 600,
        amenities: ['Projector', 'Dolby Sound', 'AC', 'Stage Lighting', 'Live Streaming'],
      },
      {
        name: 'Dr. APJ Abdul Kalam Seminar Hall',
        code: 'VEN-SEM-01',
        type: 'SEMINAR_HALL',
        category: 'SEMINAR_HALL',
        department: 'CSE',
        building: 'CS & IT Block',
        floor: '2nd Floor',
        capacity: 180,
        amenities: ['4K Projector', 'Podium Mic', 'AC', 'Wi-Fi'],
      },
      {
        name: 'Ramanujan Innovation Seminar Hall',
        code: 'VEN-SEM-02',
        type: 'SEMINAR_HALL',
        category: 'SEMINAR_HALL',
        department: 'AIML',
        building: 'AI & Data Science Block',
        floor: '1st Floor',
        capacity: 150,
        amenities: ['Smart Board', 'AC', 'Audio System', 'Wi-Fi'],
      },
      {
        name: 'C.V. Raman Allied Science Hall',
        code: 'VEN-SEM-03',
        type: 'SEMINAR_HALL',
        category: 'SEMINAR_HALL',
        department: 'ALLIED_SCIENCE',
        building: 'First Year Block',
        floor: 'Ground Floor',
        capacity: 200,
        amenities: ['Projector', 'AC', 'Mic'],
      },
      {
        name: 'Turing High-Performance Computing Lab',
        code: 'VEN-LAB-01',
        type: 'LAB',
        category: 'COMPUTER_LAB',
        department: 'CSE',
        building: 'CS & IT Block',
        floor: '3rd Floor',
        capacity: 75,
        amenities: ['75 Workstations', '10Gbps LAN', 'UPS Backup', 'AC'],
      },
      {
        name: 'Neural & Deep Learning GPU Lab',
        code: 'VEN-LAB-02',
        type: 'LAB',
        category: 'COMPUTER_LAB',
        department: 'AIML',
        building: 'AI & Data Science Block',
        floor: '2nd Floor',
        capacity: 65,
        amenities: ['GPU Workstations', 'Smart Board', 'AC'],
      },
      {
        name: 'Cyber Range & Forensics Lab',
        code: 'VEN-LAB-03',
        type: 'LAB',
        category: 'COMPUTER_LAB',
        department: 'CYBER',
        building: 'CS & IT Block',
        floor: '4th Floor',
        capacity: 60,
        amenities: ['Isolated Sandbox LAN', 'Projector', 'AC'],
      },
      {
        name: 'Executive Board & Placement Conference Room',
        code: 'VEN-CNF-01',
        type: 'CONFERENCE_ROOM',
        category: 'CONFERENCE_ROOM',
        building: 'Admin Block',
        floor: '1st Floor',
        capacity: 40,
        amenities: ['Video Conferencing', 'AC', 'Whiteboard'],
      },
      {
        name: 'VLSI & Embedded Systems Lab',
        code: 'VEN-LAB-04',
        type: 'LAB',
        category: 'ELECTRONICS_LAB',
        department: 'ECE',
        building: 'ECE Block',
        floor: '2nd Floor',
        capacity: 60,
        amenities: ['Oscilloscopes', 'FPGA Kits', 'AC'],
      },
      {
        name: 'RLJIT Central Open-Air Amphitheatre & Ground',
        code: 'VEN-OAT-01',
        type: 'OPEN_AIR_THEATRE',
        category: 'OPEN_AIR_THEATRE',
        building: 'Outdoor Campus',
        floor: 'Ground',
        capacity: 1000,
        amenities: ['Floodlights', 'Pavilion', 'PA System'],
      },
    ];

    for (const v of venuesSeed) {
      const res = await apiRequest('POST', '/venues', v, mgtToken);
      venueList.push(res.venue);
      summary.venues.created += 1;
    }
  } else {
    summary.venues.skipped = true;
    const res = await apiRequest('GET', '/venues', null, adminSessions.SUPER.token);
    venueList = res.venues || [];
  }

  // 5. Populate Venue Bookings + Multi-Tier Reviews (Idempotent)
  if (counts.venue_bookings <= 1 && venueList.length >= 5) {
    const mgtToken = adminSessions.MGT?.token || adminSessions.SUPER.token;
    const prnToken = adminSessions.PRN?.token || adminSessions.SUPER.token;
    const plcToken = adminSessions.PLC?.token || adminSessions.SUPER.token;
    const sptToken = adminSessions.SPT?.token || adminSessions.SUPER.token;

    const cseFac = facultyByDept.CSE?.[0];
    const aimlFac = facultyByDept.AIML?.[0];
    const student0 = studentSessions[0];

    const byCapDesc = [...venueList].sort((a, b) => Number(b.capacity) - Number(a.capacity));
    const v0 = byCapDesc[0];
    const v1 = byCapDesc[1];
    const v2 = byCapDesc[2];
    const v3 = byCapDesc[3];
    const v4 = byCapDesc[4];
    const v5 = byCapDesc[5] || byCapDesc[0];

    const bookingsToCreate = [
      {
        initiatorToken: facultySessions.CSE?.token || hodSessions.CSE.token,
        dept: 'CSE',
        payload: {
          venue_id: v0.id,
          event_title: 'National Hackathon: RLJIT CodeSprint 2026',
          purpose: '24-hour inter-collegiate coding hackathon',
          expected_headcount: Math.min(350, Number(v0.capacity)),
          booking_date: futureIsoDate(5),
          start_time: '09:00',
          end_time: '18:00',
          department: 'CSE',
        },
        targetStage: 'APPROVED',
      },
      {
        initiatorToken: facultySessions.CSE?.token || hodSessions.CSE.token,
        dept: 'CSE',
        payload: {
          venue_id: v1.id,
          coordinator_id: cseFac?.id,
          event_title: 'Infosys Pre-Placement Talk & Technical Assessment',
          purpose: 'Campus recruitment drive orientation for final year students',
          expected_headcount: Math.min(150, Number(v1.capacity)),
          booking_date: futureIsoDate(6),
          start_time: '10:00',
          end_time: '13:00',
          department: 'CSE',
        },
        targetStage: 'APPROVED',
      },
      {
        initiatorToken: student0 ? student0.token : facultySessions.AIML.token,
        dept: student0?.user?.department || 'AIML',
        payload: {
          venue_id: v2.id,
          coordinator_id: aimlFac?.id || cseFac?.id,
          event_title: 'AI & GenAI Student Tech Symposium',
          purpose: 'Student-led workshop on LLM fine-tuning',
          expected_headcount: Math.min(110, Number(v2.capacity)),
          booking_date: futureIsoDate(8),
          start_time: '14:00',
          end_time: '17:00',
          department: student0?.user?.department || 'AIML',
        },
        targetStage: 'PENDING_PRINCIPAL',
      },
      {
        initiatorToken: facultySessions.ECE?.token || hodSessions.ECE.token,
        dept: 'ECE',
        payload: {
          venue_id: v3.id,
          event_title: 'VLSI & Embedded Systems Industry Seminar',
          purpose: 'Guest lecture by semiconductor industry architects',
          expected_headcount: Math.min(140, Number(v3.capacity)),
          booking_date: futureIsoDate(10),
          start_time: '10:00',
          end_time: '12:30',
          department: 'ECE',
        },
        targetStage: 'PENDING_MANAGEMENT',
      },
      {
        initiatorToken: facultySessions.ALLIED_SCIENCE?.token || hodSessions.ALLIED_SCIENCE.token,
        dept: 'ALLIED_SCIENCE',
        payload: {
          venue_id: v4.id,
          coordinator_id: facultyByDept.ALLIED_SCIENCE?.[0]?.id,
          event_title: 'VTU Inter-Collegiate Tech & Sports Conclave',
          purpose: 'Annual inter-collegiate conclave opening ceremony',
          expected_headcount: Math.min(100, Number(v4.capacity)),
          booking_date: futureIsoDate(12),
          start_time: '08:30',
          end_time: '16:30',
          department: 'ALLIED_SCIENCE',
        },
        targetStage: 'PARTIAL_AGREED',
      },
      {
        initiatorToken: facultySessions.DS?.token || hodSessions.DS.token,
        dept: 'DS',
        payload: {
          venue_id: v5.id,
          event_title: 'Data Science Bootcamp & Kaggle Sprint',
          purpose: 'Hands-on Spark & ML pipeline lab session',
          expected_headcount: Math.min(60, Number(v5.capacity)),
          booking_date: futureIsoDate(14),
          start_time: '09:30',
          end_time: '13:30',
          department: 'DS',
        },
        targetStage: 'PENDING_HOD',
      },
    ];

    for (const b of bookingsToCreate) {
      const created = await apiRequest('POST', '/venues/bookings', b.payload, b.initiatorToken);
      const bookingId = created.booking.id;
      summary.bookings.created += 1;

      const hodToken = hodSessions[b.dept]?.token || adminSessions.SUPER.token;

      if (b.targetStage === 'PENDING_MANAGEMENT' || b.targetStage === 'PENDING_PRINCIPAL' || b.targetStage === 'APPROVED') {
        await apiRequest(
          'PATCH',
          `/venues/bookings/${bookingId}/review`,
          { action: 'APPROVE', remarks: 'HOD verified department schedule' },
          hodToken
        );
        summary.bookings.reviewsExecuted += 1;
      }

      if (b.targetStage === 'PENDING_PRINCIPAL' || b.targetStage === 'APPROVED') {
        await apiRequest(
          'PATCH',
          `/venues/bookings/${bookingId}/review`,
          { action: 'APPROVE', remarks: 'Management cleared logistics & facilities' },
          mgtToken
        );
        summary.bookings.reviewsExecuted += 1;
      }

      if (b.targetStage === 'APPROVED') {
        await apiRequest(
          'PATCH',
          `/venues/bookings/${bookingId}/review`,
          { action: 'APPROVE', remarks: 'Principal granted final approval' },
          prnToken
        );
        summary.bookings.reviewsExecuted += 1;
      }

      if (b.targetStage === 'PARTIAL_AGREED') {
        await apiRequest(
          'PATCH',
          `/venues/bookings/${bookingId}/review`,
          {
            action: 'PARTIAL',
            remarks: 'Ensure first-aid and hydration stations are arranged',
            terms_and_conditions: ['First-aid station mandatory', 'Cleanup by 17:30'],
          },
          hodToken
        );
        summary.bookings.reviewsExecuted += 1;
      }
    }
  } else {
    summary.bookings.skipped = true;
  }

  // 6. Populate Manual Attendance (Idempotent)
  const targetDepts = ['ALLIED_SCIENCE', 'CSE', 'AIML', 'DS', 'CYBER', 'ECE', 'ME'];
  if (counts.attendance_records === 0) {
    const attDates = [pastIsoDate(3), pastIsoDate(2), pastIsoDate(1)];
    for (const dept of targetDepts) {
      const deptStudents = studentsByDept[dept] || [];
      if (deptStudents.length === 0) continue;

      // Group up to 2 sections per dept, up to 10 students each
      const bySecSem = new Map();
      for (const st of deptStudents) {
        const k = `${st.semester}:${st.section}`;
        if (!bySecSem.has(k)) bySecSem.set(k, []);
        if (bySecSem.get(k).length < 10) bySecSem.get(k).push(st);
      }

      const selectedGroups = [...bySecSem.entries()].slice(0, 2);
      const token = facultySessions[dept]?.token || hodSessions[dept].token;
      const subjects = DEPT_SUBJECTS[dept] || DEPT_SUBJECTS.CSE;

      for (const [secKey, groupStudents] of selectedGroups) {
        const [semStr, sec] = secKey.split(':');
        const semester = Number(semStr);
        for (let dIdx = 0; dIdx < attDates.length; dIdx += 1) {
          const [subCode] = subjects[dIdx % subjects.length];
          const records = groupStudents.map((st, idx) => ({
            student_id: st.user_id,
            status: (idx + dIdx) % 5 === 0 ? 'ABSENT' : 'PRESENT',
          }));
          const resp = await apiRequest(
            'POST',
            '/attendance/manual',
            {
              department: dept,
              semester,
              section: sec,
              subject_code: subCode,
              attendance_date: attDates[dIdx],
              period_no: dIdx + 1,
              records,
            },
            token
          );
          summary.attendance.recordsCreated += resp.count ?? records.length;
        }
      }
    }
  } else {
    summary.attendance.skipped = true;
  }

  // 7. Populate Manual CIE Marks (Idempotent)
  if (counts.cie_marks === 0) {
    for (const dept of targetDepts) {
      const deptStudents = (studentsByDept[dept] || []).slice(0, 12);
      if (deptStudents.length === 0) continue;

      const token = facultySessions[dept]?.token || hodSessions[dept].token;
      const subjects = (DEPT_SUBJECTS[dept] || DEPT_SUBJECTS.CSE).slice(0, 2);

      for (const [subCode, subName] of subjects) {
        const records = deptStudents.map((st, idx) => ({
          student_id: st.user_id,
          semester: st.semester,
          cie1: 28 + ((idx * 3) % 12),
          cie2: 30 + ((idx * 5) % 10),
          cie3: 32 + ((idx * 2) % 8),
          assignment: 8 + (idx % 3),
        }));
        const resp = await apiRequest(
          'POST',
          '/cie/manual',
          {
            department: dept,
            subject_code: subCode,
            subject_name: subName,
            max_marks: 50,
            records,
          },
          token
        );
        summary.cie.recordsCreated += resp.count ?? records.length;
      }
    }
  } else {
    summary.cie.skipped = true;
  }

  // 8. Populate Placement Drives (Idempotent)
  if (counts.placement_drives === 0) {
    const plcToken = adminSessions.PLC?.token || adminSessions.SUPER.token;
    const drives = [
      {
        company_name: 'Infosys',
        role_title: 'Systems Engineer Specialist',
        package_lpa: 9.5,
        min_cgpa: 7.0,
        eligible_branches: ['CSE', 'AIML', 'DS', 'CYBER', 'ECE'],
        drive_date: futureIsoDate(15),
        status: 'OPEN',
      },
      {
        company_name: 'TCS Digital',
        role_title: 'Software Developer',
        package_lpa: 7.5,
        min_cgpa: 6.5,
        eligible_branches: ['CSE', 'AIML', 'DS', 'CYBER', 'ECE', 'ME'],
        drive_date: futureIsoDate(20),
        status: 'OPEN',
      },
      {
        company_name: 'Amazon',
        role_title: 'SDE-1 (University Grad)',
        package_lpa: 26.0,
        min_cgpa: 8.0,
        eligible_branches: ['CSE', 'AIML', 'DS', 'CYBER'],
        drive_date: futureIsoDate(25),
        status: 'OPEN',
      },
      {
        company_name: 'Bosch Global Software',
        role_title: 'Embedded & Automotive Engineer',
        package_lpa: 8.2,
        min_cgpa: 7.0,
        eligible_branches: ['ECE', 'ME', 'CSE'],
        drive_date: futureIsoDate(30),
        status: 'OPEN',
      },
      {
        company_name: 'Mercedes-Benz R&D India',
        role_title: 'Graduate Engineer Trainee',
        package_lpa: 12.0,
        min_cgpa: 7.5,
        eligible_branches: ['ME', 'ECE', 'AIML', 'CSE'],
        drive_date: futureIsoDate(35),
        status: 'OPEN',
      },
      {
        company_name: 'Wipro',
        role_title: 'Project Engineer',
        package_lpa: 5.5,
        min_cgpa: 6.0,
        eligible_branches: ['CSE', 'AIML', 'DS', 'CYBER', 'ECE', 'ME'],
        drive_date: pastIsoDate(10),
        status: 'COMPLETED',
      },
    ];

    const createdDrives = [];
    for (const d of drives) {
      const res = await apiRequest('POST', '/placements/drives', d, plcToken);
      createdDrives.push(res.drive);
      summary.placements.drivesCreated += 1;
    }

    // Have eligible sample students apply to an OPEN drive
    for (const s of studentSessions) {
      const openDrive = createdDrives.find((d) => d.status === 'OPEN' && d.company_name === 'TCS Digital');
      if (!openDrive) break;
      try {
        await apiRequest('POST', `/placements/drives/${openDrive.id}/apply`, {}, s.token);
        summary.placements.applicationsSubmitted += 1;
      } catch {
        // Ignore if student CGPA/branch ineligible
      }
    }
  } else {
    summary.placements.skipped = true;
    const appCntRes = await pool.query('SELECT COUNT(*)::int AS c FROM placement_applications');
    if (appCntRes.rows[0].c === 0 && studentSessions.length > 0) {
      const plcToken = adminSessions.PLC?.token || adminSessions.SUPER.token;
      const drivesRes = await apiRequest('GET', '/placements/drives', null, plcToken);
      const openDrive = (drivesRes.drives || []).find((d) => d.status === 'OPEN' && d.company_name === 'TCS Digital');
      if (openDrive) {
        for (const s of studentSessions) {
          try {
            await apiRequest('POST', `/placements/drives/${openDrive.id}/apply`, {}, s.token);
            summary.placements.applicationsSubmitted += 1;
          } catch {
            // Ignore if student CGPA/branch ineligible
          }
        }
      }
    }
  }

  // 9. Populate Finance Records (Idempotent)
  if (counts.finance_records === 0) {
    const accToken = adminSessions.ACC?.token || adminSessions.SUPER.token;
    const feeTypes = [
      { fee_type: 'TUITION_FEE', amount_due: 85000, paid: 85000, fine: 0 },
      { fee_type: 'EXAM_FEE', amount_due: 2500, paid: 0, fine: 0 },
      { fee_type: 'HOSTEL_FEE', amount_due: 60000, paid: 30000, fine: 500 },
      { fee_type: 'LAB_DEVELOPMENT_FEE', amount_due: 5000, paid: 5000, fine: 0 },
      { fee_type: 'TRANSPORT_FEE', amount_due: 18000, paid: 9000, fine: 0 },
    ];

    let firstPartialId = null;
    for (const dept of targetDepts) {
      const deptStudents = (studentsByDept[dept] || []).slice(0, 4);
      for (let i = 0; i < deptStudents.length; i += 1) {
        const st = deptStudents[i];
        const tpl = feeTypes[i % feeTypes.length];
        const res = await apiRequest(
          'POST',
          '/finance/records',
          {
            student_id: st.user_id,
            fee_type: tpl.fee_type,
            amount_due: tpl.amount_due,
            amount_paid: tpl.paid,
            fine_amount: tpl.fine,
            due_date: futureIsoDate(21),
          },
          accToken
        );
        summary.finance.recordsCreated += 1;
        if (!firstPartialId && res.record.status === 'PARTIAL') {
          firstPartialId = res.record.id;
        }
      }
    }

    if (firstPartialId) {
      await apiRequest(
        'PATCH',
        `/finance/records/${firstPartialId}/pay`,
        { payment_amount: 5000 },
        accToken
      );
      summary.finance.paymentsRecorded += 1;
    }
  } else {
    summary.finance.skipped = true;
  }

  console.log('FINAL_SUMMARY:', JSON.stringify(summary, null, 2));
  await pool.end();
}

main().catch(async (err) => {
  console.error('FATAL:', err);
  try {
    await pool.end();
  } catch {
    // ignore
  }
  process.exit(1);
});
