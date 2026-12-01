import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BACKEND_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(BACKEND_DIR, '..');
const CREDENTIALS_DIR = path.join(ROOT_DIR, 'credentials');
const DATA_MAP_PATH = path.join(BACKEND_DIR, 'seed_data', 'rljit_data_map.json');
const RLJIT_DATA_ROOT =
  process.env.RLJIT_DATA_DIR || 'E:\\Community_Based_Project_RLJIT_Arcade\\rljit_arcade_data';

const API_BASE = 'http://127.0.0.1:5000/api/v1';
const BOOTSTRAP_KEY =
  process.env.BOOTSTRAP_SECRET || 'RLJIT_SUPER_MASTERMIND_BOOTSTRAP_KEY_2026';

const BATCH_SIZE = 10;

// Map scraped department names to backend department codes (aligning CYBER with credentials/CYBER)
const DEPT_NAME_TO_CODE = {
  'Department of Computer Science and Engineering': 'CSE',
  'Department of Electronics and Communication Engineering': 'ECE',
  'Department of Mechanical Engineering': 'ME',
  'Computer Science & Engineering (Artificial Intelligence & Machine Learning)': 'AIML',
  'Computer Science & Engineering (Data Science)': 'DS',
  'Department of Computer Science (Cyber Security)': 'CYBER',
  'Department of Allied Sciences': 'ALLIED_SCIENCE',
  'Master of Business Administration': 'MBA',
  'Department of Computer Science and Engineering - M.Tech': 'MTECH',
};

const ALL_DEPARTMENTS = [
  'AIML',
  'DS',
  'CYBER',
  'CSE',
  'ME',
  'ECE',
  'ALLIED_SCIENCE',
  'MBA',
  'MTECH',
  'MATH_SCI',
  'PHY_CHEM',
  'HUMANITIES',
  'RND_ACADEMICS',
];

const DEPT_SECTIONS = {
  ALLIED_SCIENCE: ['1A', '1B', '1C', '1D', '1E', '1F', '1G', '1H'],
  CSE: ['2A', '2B', '2C', '3A', '3B', '3C', '4A', '4B', '4C'],
  AIML: ['2A', '3A', '4A'],
  DS: ['2A', '3A', '4A'],
  CYBER: ['2A', '3A', '4A'],
  ECE: ['2A', '3A', '4A'],
  ME: ['2A', '3A', '4A'],
  MBA: ['1A', '2A'],
  MTECH: ['1A', '2A'],
};

const MIN_FACULTY_PER_DEPT = {
  ALLIED_SCIENCE: 22,
  CSE: 25,
  AIML: 16,
  ECE: 18,
  ME: 17,
  DS: 12,
  CYBER: 12,
  MBA: 8,
  MTECH: 8,
  MATH_SCI: 6,
  PHY_CHEM: 6,
  HUMANITIES: 6,
  RND_ACADEMICS: 6,
};

const DUMMY_NAMES = [
  'Dr. Arvind Kulkarni',
  'Prof. Sneha Deshpande',
  'Prof. Karthik Hegde',
  'Dr. Rashmi Patil',
  'Prof. Chetan Gowda',
  'Prof. Divya Bhat',
  'Prof. Mohan Rao',
  'Dr. Pallavi Joshi',
  'Prof. Sandeep Nair',
  'Prof. Kavya Shetty',
  'Prof. Vinayaka Murthy',
  'Dr. Nandini Iyer',
  'Prof. Rajeshwari Kamath',
  'Prof. Harish Acharya',
  'Prof. Meghana Menon',
  'Prof. Prajwal Shenoy',
  'Dr. Vishwanath Sharma',
  'Prof. Bhavana Varghese',
  'Prof. Tejaswini Gupta',
  'Prof. Naveen Kumar',
  'Prof. Anitha Reddy',
  'Prof. Girish Verma',
  'Dr. Deepika Srinivasan',
  'Prof. Rohith Chavan',
  'Prof. Sowmya Narayan',
  'Prof. Ashwin Prasad',
  'Prof. Keerthi Malhotra',
  'Prof. Raghavendra Dixit',
  'Dr. Sunitha Krishnan',
  'Prof. Vikramaditya Rao',
];

// --- CSV Parser (RFC 4180 compliant) ---
function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      // skip CR
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  if (rows.length === 0) return [];
  const headers = rows[0].map((h) => h.trim());
  const records = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length === 1 && r[0].trim() === '') continue;
    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = (r[j] ?? '').trim();
    }
    records.push(obj);
  }
  return records;
}

function csvEscape(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

async function writeCSV(filePath, headers, rows) {
  let targetPath = filePath;
  if (path.basename(targetPath) === 'student_credentials.csv' && fs.existsSync(targetPath)) {
    targetPath = path.join(path.dirname(targetPath), 'student_credentials_local.csv');
  }
  await fsp.mkdir(path.dirname(targetPath), { recursive: true });
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push(headers.map((h) => csvEscape(r[h] ?? '')).join(','));
  }
  await fsp.writeFile(targetPath, lines.join('\n') + '\n', 'utf8');
}

function slugifyName(name) {
  return String(name || 'user')
    .toLowerCase()
    .replace(/\b(dr|prof|mr|mrs|ms|sri|smt|late)\.?\s*/g, '')
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 32) || 'user';
}

let phoneCounter = 9100000000;
function nextPhone() {
  phoneCounter += 1;
  return `+91${phoneCounter}`;
}

function normalizeClassification(designation, category) {
  const d = String(designation || '').toLowerCase();
  const c = String(category || '').toLowerCase();
  if (d.includes('associate professor') || d.includes('assoc')) return 'Associate Professor';
  if (d.includes('assistant professor') || d.includes('asst')) return 'Assistant Professor';
  if (d.includes('professor')) return 'Professor';
  if (d.includes('programmer')) return 'Programmer';
  if (d.includes('lab') || d.includes('instructor') || d.includes('mechanic') || d.includes('attender') || c === 'supporting_staff') {
    return 'Lab Assistant';
  }
  return 'Assistant Professor';
}

async function apiRequest(endpoint, { method = 'GET', token = null, headers = {}, body = null } = {}) {
  const reqHeaders = { ...headers };
  if (token) reqHeaders['Authorization'] = `Bearer ${token}`;
  if (body && !(body instanceof FormData)) {
    reqHeaders['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers: reqHeaders,
    body: body ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = { success: false, error: `HTTP ${res.status}` };
  }
  return { status: res.status, ok: res.ok, data };
}

async function runInBatches(items, batchSize, fn) {
  const results = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const batchRes = await Promise.all(batch.map((item, idx) => fn(item, i + idx)));
    results.push(...batchRes);
  }
  return results;
}

async function authenticateSuperAdmin() {
  const username = 'RLSUPER001';
  const candidates = [];
  if (process.env.SUPER_ADMIN_PASSWORD) candidates.push(process.env.SUPER_ADMIN_PASSWORD);
  candidates.push('admin1234');

  const adminCsvPath = path.join(CREDENTIALS_DIR, 'ADMIN_PORTALS', 'admin_credentials.csv');
  if (fs.existsSync(adminCsvPath)) {
    const rows = parseCSV(await fsp.readFile(adminCsvPath, 'utf8'));
    const sa = rows.find((r) => r.adminTier === 'SUPER_ADMIN' || r.username === 'RLSUPER001');
    if (sa && sa.temporaryPassword && !candidates.includes(sa.temporaryPassword)) {
      candidates.push(sa.temporaryPassword);
    }
  }

  let loginRes = null;
  let usedPassword = candidates[0];
  for (const pw of candidates) {
    const res = await apiRequest('/auth/login', {
      method: 'POST',
      body: { username, password: pw },
    });
    if (res.ok) {
      loginRes = res;
      usedPassword = pw;
      break;
    }
    loginRes = res;
  }

  if (!loginRes || !loginRes.ok) {
    // Try bootstrap only if 0 super admins exist
    const bootRes = await apiRequest('/auth/bootstrap-super-admin', {
      method: 'POST',
      headers: { 'x-bootstrap-key': BOOTSTRAP_KEY },
      body: {
        fullName: 'Super Admin',
        email: 'superadmin@rljit.ac.in',
        phone: '+919888877777',
        password: usedPassword,
      },
    });
    if (bootRes.ok) {
      usedPassword = bootRes.data.temporaryPassword;
      loginRes = await apiRequest('/auth/login', {
        method: 'POST',
        body: { username: bootRes.data.username, password: usedPassword },
      });
    } else {
      throw new Error(`Super Admin login failed (${loginRes?.status}: ${loginRes?.data?.error}) and bootstrap returned (${bootRes.status}: ${bootRes.data?.error})`);
    }
  }

  const token = loginRes.data?.token;
  if (!token) throw new Error('No JWT token returned from Super Admin login');
  console.log(`[Auth] Logged in as Super Admin: ${username}`);
  return {
    token,
    superAdminRecord: {
      username,
      temporaryPassword: usedPassword,
      fullName: 'Super Admin',
      email: 'superadmin@rljit.ac.in',
      baseRole: 'ADMIN',
      adminTier: 'SUPER_ADMIN',
      classification_or_entryType: 'SUPER_ADMIN',
      entrySource: 'DUMMY',
    },
  };
}

function classifyDocumentTier(localPath) {
  const norm = localPath.replace(/\\/g, '/');
  const base = path.basename(norm);
  if (norm.startsWith('rljit_downloads/governance/')) {
    if (
      /EOA_Report|RLJIT_EOA_Report|VTU_Affiliation|RLJIT_MANDATORY_DISCLOSURE|RTI/i.test(base)
    ) {
      return 'SENSITIVE_ADMIN';
    }
    return 'HOD_AND_ADMIN';
  }
  if (
    /rljit_downloads\/departments\/[^/]+\/faculty_profiles\//i.test(norm) ||
    base === 'View_Document_MOMs.pdf'
  ) {
    return 'FACULTY_INTERNAL';
  }
  return 'STUDENT_PUBLIC';
}

function extractDocDepartment(localPath) {
  const m = localPath.replace(/\\/g, '/').match(/rljit_downloads\/departments\/([^/]+)\//i);
  if (!m) return null;
  const raw = m[1].toUpperCase();
  if (raw === 'CY') return 'CYBER';
  return raw;
}

function extractDocCategory(localPath, likelyCategory) {
  if (likelyCategory) return likelyCategory.toUpperCase().replace(/[^A-Z0-9_]+/g, '_').slice(0, 64);
  const parts = localPath.replace(/\\/g, '/').split('/');
  return (parts[1] || 'GENERAL').toUpperCase().slice(0, 64);
}

async function main() {
  const stats = {
    realHods: 0,
    dummyHods: 0,
    realFaculty: 0,
    dummyFaculty: 0,
    classCoordinators: 0,
    realAdmins: 0,
    dummyAdmins: 0,
    studentsSynced: 0,
    studentsSkippedConflict: 0,
    studentsFailed: 0,
    collegeMetadata: 0,
    documentsPopulated: 0,
    documentsSkippedUnsupported: 0,
    documentsSkippedExisting: 0,
    conflicts: 0,
  };

  const { token, superAdminRecord } = await authenticateSuperAdmin();
  const dataMap = JSON.parse(await fsp.readFile(DATA_MAP_PATH, 'utf8'));

  // 1. Parse Real Scraped CSVs (READ-ONLY)
  const overviewCsv = parseCSV(
    await fsp.readFile(path.join(RLJIT_DATA_ROOT, 'rljit_data', 'rljit_departments_overview.csv'), 'utf8')
  );
  const facultyCsv = parseCSV(
    await fsp.readFile(path.join(RLJIT_DATA_ROOT, 'rljit_data', 'rljit_departments_faculty.csv'), 'utf8')
  );
  const leadershipCsv = parseCSV(
    await fsp.readFile(path.join(RLJIT_DATA_ROOT, 'rljit_data', 'rljit_about_leadership.csv'), 'utf8')
  );

  // 2. Build Authority Provisioning Queue
  const hodPayloads = [];
  const scrapedHodDepts = new Set();

  // Real HODs from rljit_departments_overview.csv
  overviewCsv.forEach((row, idx) => {
    const dept = DEPT_NAME_TO_CODE[row.department_name];
    if (!dept) return;
    scrapedHodDepts.add(dept);
    const fullName = row.hod_name.trim();
    const slug = slugifyName(fullName);
    hodPayloads.push({
      authorityType: 'HOD',
      fullName,
      email: `hod.${dept.toLowerCase()}.${slug}@rljit.edu.in`,
      phone: nextPhone(),
      department: dept,
      designation: 'Head & Professor',
      classification: 'HOD',
      entrySource: 'REAL_RLJIT',
    });
  });

  // Dummy HODs for remaining non-scraped departments in credentials/
  const dummyHodNames = {
    MATH_SCI: 'Dr. Padmavathi Iyer',
    PHY_CHEM: 'Dr. Girish Shenoy',
    HUMANITIES: 'Dr. Anuradha Menon',
    RND_ACADEMICS: 'Dr. Hariprasad Rao',
  };
  for (const dept of ALL_DEPARTMENTS) {
    if (scrapedHodDepts.has(dept)) continue;
    hodPayloads.push({
      authorityType: 'HOD',
      fullName: dummyHodNames[dept] || `Dr. ${dept} HOD`,
      email: `hod.${dept.toLowerCase()}@rljit.edu.in`,
      phone: nextPhone(),
      department: dept,
      designation: 'Professor & HOD',
      classification: 'HOD',
      entrySource: 'DUMMY',
    });
  }

  // Portal Admins (ADM, ACC, PLC, SPT, MGT, PRN, EXM)
  const principalRow = leadershipCsv.find((r) => /principal/i.test(r.role) && !/vice/i.test(r.role));
  const mgtRow = leadershipCsv.find((r) => /ceo/i.test(r.role)) || leadershipCsv.find((r) => /chairman/i.test(r.role));

  const adminPayloads = [
    {
      authorityType: 'REGULAR_ADMIN',
      sectionCode: 'ADM',
      fullName: 'Kiran Kumar',
      email: 'admission.admin@rljit.in',
      phone: nextPhone(),
      entrySource: 'DUMMY',
    },
    {
      authorityType: 'REGULAR_ADMIN',
      sectionCode: 'ADM',
      fullName: 'Raghavendra Kulkarni',
      email: 'portal.adm@rljit.edu.in',
      phone: nextPhone(),
      entrySource: 'DUMMY',
    },
    {
      authorityType: 'REGULAR_ADMIN',
      sectionCode: 'ACC',
      fullName: 'Meenakshi Deshpande',
      email: 'portal.acc@rljit.edu.in',
      phone: nextPhone(),
      entrySource: 'DUMMY',
    },
    {
      authorityType: 'REGULAR_ADMIN',
      sectionCode: 'PLC',
      fullName: 'Siddharth Nair',
      email: 'portal.plc@rljit.edu.in',
      phone: nextPhone(),
      entrySource: 'DUMMY',
    },
    {
      authorityType: 'REGULAR_ADMIN',
      sectionCode: 'SPT',
      fullName: 'Vikramaditya Gowda',
      email: 'portal.spt@rljit.edu.in',
      phone: nextPhone(),
      entrySource: 'DUMMY',
    },
    {
      authorityType: 'REGULAR_ADMIN',
      sectionCode: 'MGT',
      fullName: mgtRow?.person_name?.trim() || 'Sri J Nagendra Swamy',
      email: 'portal.mgt@rljit.edu.in',
      phone: nextPhone(),
      entrySource: mgtRow ? 'REAL_RLJIT' : 'DUMMY',
    },
    {
      authorityType: 'REGULAR_ADMIN',
      sectionCode: 'PRN',
      fullName: principalRow?.person_name?.trim() || 'Dr. Murali G',
      email: 'portal.prn@rljit.edu.in',
      phone: nextPhone(),
      entrySource: principalRow ? 'REAL_RLJIT' : 'DUMMY',
    },
    {
      authorityType: 'REGULAR_ADMIN',
      sectionCode: 'EXM',
      fullName: 'Dr. Kavitha Subramanian',
      email: 'portal.exm@rljit.edu.in',
      phone: nextPhone(),
      entrySource: 'DUMMY',
    },
  ];

  // Real Faculty from rljit_departments_faculty.csv
  const facultyPayloads = [];
  const realCountByDept = {};
  const hodNamesByDept = {};
  for (const h of hodPayloads) {
    hodNamesByDept[h.department] = h.fullName.toLowerCase().replace(/[^a-z]/g, '');
  }

  facultyCsv.forEach((row, idx) => {
    const dept = DEPT_NAME_TO_CODE[row.department_name];
    if (!dept) return;
    const fullName = row.faculty_name.trim();
    const normName = fullName.toLowerCase().replace(/[^a-z]/g, '');
    const desigLower = (row.designation || '').toLowerCase();
    // Skip if this row is the department's HOD already provisioned above
    if (
      (desigLower.includes('head') && !desigLower.includes('vice')) ||
      normName === hodNamesByDept[dept]
    ) {
      return;
    }

    const classification = normalizeClassification(row.designation, row.category);
    const slug = slugifyName(fullName);
    realCountByDept[dept] = (realCountByDept[dept] || 0) + 1;

    facultyPayloads.push({
      authorityType: 'FACULTY',
      fullName,
      email: `${slug}.${dept.toLowerCase()}.${idx + 1}@rljit.edu.in`,
      phone: nextPhone(),
      department: dept,
      designation: row.designation || classification,
      classification,
      subRoles: ['TEACHER'],
      entrySource: 'REAL_RLJIT',
    });
  });

  // Supplemental Dummy Faculty so every department has enough teachers
  let dummyIdx = 0;
  for (const dept of ALL_DEPARTMENTS) {
    const existing = realCountByDept[dept] || 0;
    const target = MIN_FACULTY_PER_DEPT[dept] || 6;
    const needed = Math.max(0, target - existing);
    for (let k = 0; k < needed; k++) {
      const baseName = DUMMY_NAMES[dummyIdx % DUMMY_NAMES.length];
      dummyIdx += 1;
      const classification = k % 5 === 4 ? 'Lab Assistant' : k % 3 === 0 ? 'Associate Professor' : 'Assistant Professor';
      const slug = slugifyName(baseName);
      facultyPayloads.push({
        authorityType: 'FACULTY',
        fullName: baseName,
        email: `${slug}.dummy.${dept.toLowerCase()}.${k + 1}@rljit.edu.in`,
        phone: nextPhone(),
        department: dept,
        designation: classification,
        classification,
        subRoles: ['TEACHER'],
        entrySource: 'DUMMY',
      });
    }
  }

  // Dedicated Class Coordinators (1 per section across every department & year)
  const ccPayloads = [];
  for (const [dept, sections] of Object.entries(DEPT_SECTIONS)) {
    for (const sec of sections) {
      const baseName = DUMMY_NAMES[dummyIdx % DUMMY_NAMES.length];
      dummyIdx += 1;
      const slug = slugifyName(baseName);
      ccPayloads.push({
        authorityType: 'FACULTY',
        fullName: baseName,
        email: `cc.${dept.toLowerCase()}.${sec.toLowerCase()}.${slug}@rljit.edu.in`,
        phone: nextPhone(),
        department: dept,
        sectionCode: sec,
        assignedSection: sec,
        designation: 'Class Coordinator & Assistant Professor',
        classification: 'Assistant Professor',
        subRoles: ['CLASS_COORDINATOR', 'TEACHER'],
        entrySource: 'DUMMY',
      });
    }
  }

  // Helper to provision an authority batch
  async function provisionBatch(items, categoryLabel) {
    const provisioned = [];
    await runInBatches(items, BATCH_SIZE, async (item) => {
      const { entrySource, ...payload } = item;
      const res = await apiRequest('/super-admin/provision-authority', {
        method: 'POST',
        token,
        body: payload,
      });
      if (res.ok) {
        provisioned.push({
          username: res.data.username,
          temporaryPassword: res.data.temporaryPassword,
          fullName: item.fullName,
          email: item.email,
          baseRole: res.data.roleAssigned?.baseRole || '',
          adminTier: res.data.roleAssigned?.adminTier || '',
          classification_or_entryType: item.sectionCode || item.classification || item.designation || '',
          department: item.department || '',
          coreBranch: '',
          year: '',
          semester: '',
          assignedSection: item.assignedSection || item.sectionCode || '',
          subRoles: (res.data.roleAssigned?.subRoles || []).join('|'),
          entrySource,
        });
        if (categoryLabel === 'HOD') {
          if (entrySource === 'REAL_RLJIT') stats.realHods++;
          else stats.dummyHods++;
        } else if (categoryLabel === 'FACULTY') {
          if (entrySource === 'REAL_RLJIT') stats.realFaculty++;
          else stats.dummyFaculty++;
        } else if (categoryLabel === 'CC') {
          stats.classCoordinators++;
        } else if (categoryLabel === 'ADMIN') {
          if (entrySource === 'REAL_RLJIT') stats.realAdmins++;
          else stats.dummyAdmins++;
        }
      } else if (res.status === 409) {
        stats.conflicts++;
      } else {
        console.warn(`[Provision ${categoryLabel}] Failed for ${item.fullName} (${item.department || item.sectionCode}): ${res.status} ${res.data?.error}`);
      }
    });
    return provisioned;
  }

  console.log(`[Provision] Provisioning ${adminPayloads.length} Portal Admins...`);
  const provisionedAdmins = await provisionBatch(adminPayloads, 'ADMIN');

  console.log(`[Provision] Provisioning ${hodPayloads.length} HODs...`);
  const provisionedHods = await provisionBatch(hodPayloads, 'HOD');

  console.log(`[Provision] Provisioning ${facultyPayloads.length} Faculty...`);
  const provisionedFaculty = await provisionBatch(facultyPayloads, 'FACULTY');

  console.log(`[Provision] Provisioning ${ccPayloads.length} Class Coordinators...`);
  const provisionedCCs = await provisionBatch(ccPayloads, 'CC');

  // 3. Write credentials/ CSVs (NEVER touch student_credentials.csv)
  const CRED_HEADERS = [
    'username',
    'temporaryPassword',
    'fullName',
    'email',
    'baseRole',
    'adminTier',
    'classification_or_entryType',
    'department',
    'coreBranch',
    'year',
    'semester',
    'assignedSection',
    'subRoles',
    'entrySource',
  ];

  await writeCSV(
    path.join(CREDENTIALS_DIR, 'ADMIN_PORTALS', 'admin_credentials.csv'),
    CRED_HEADERS,
    [superAdminRecord, ...provisionedAdmins]
  );

  await writeCSV(
    path.join(CREDENTIALS_DIR, 'ADMIN_PORTALS', 'all_hods.csv'),
    CRED_HEADERS,
    provisionedHods
  );

  for (const dept of ALL_DEPARTMENTS) {
    const deptDir = path.join(CREDENTIALS_DIR, dept);
    await writeCSV(
      path.join(deptDir, 'hod_credentials.csv'),
      CRED_HEADERS,
      provisionedHods.filter((r) => r.department === dept)
    );
    await writeCSV(
      path.join(deptDir, 'faculty_credentials.csv'),
      CRED_HEADERS,
      provisionedFaculty.filter((r) => r.department === dept)
    );
    await writeCSV(
      path.join(deptDir, 'class_coordinator_credentials.csv'),
      CRED_HEADERS,
      provisionedCCs.filter((r) => r.department === dept)
    );
  }
  console.log('[Credentials] Updated HOD, Faculty, Class Coordinator, and Admin CSVs (student_credentials.csv untouched).');

  // 4. Sync Existing Students Idempotently (READ-ONLY on student_credentials.csv)
  const studentFiles = [];
  for (const entry of await fsp.readdir(CREDENTIALS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const scPath = path.join(CREDENTIALS_DIR, entry.name, 'student_credentials.csv');
    if (fs.existsSync(scPath)) studentFiles.push(scPath);
  }

  const allStudents = [];
  for (const scPath of studentFiles) {
    const rows = parseCSV(await fsp.readFile(scPath, 'utf8'));
    for (const r of rows) {
      allStudents.push(r);
    }
  }

  console.log(`[Students] Syncing ${allStudents.length} students via POST /api/v1/portals/provision-student...`);
  const studentSyncLog = [];
  const sectionLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

  await runInBatches(allStudents, BATCH_SIZE, async (stu, idx) => {
    const dept = (stu.department || '').trim().toUpperCase();
    const coreBranch = (stu.coreBranch || dept).trim().toUpperCase();
    const sem = parseInt(stu.semester || '1', 10);
    const acadYear = parseInt(stu.year || '1', 10);
    const entryType = (stu.classification_or_entryType || 'REGULAR').trim().toUpperCase();

    // Derive admissionYear from USN (e.g., 1RL25CSE001 -> 2025)
    let admissionYear = 2026;
    const usnMatch = (stu.username || '').match(/^1RL(\d{2})/i);
    if (usnMatch) {
      admissionYear = 2000 + parseInt(usnMatch[1], 10);
    }

    // Derive deterministic section within department
    const maxSections = (DEPT_SECTIONS[dept] || ['A']).length;
    const secIdx = idx % maxSections;
    const section = sectionLetters[secIdx] || 'A';

    const phone = nextPhone();
    const res = await apiRequest('/portals/provision-student', {
      method: 'POST',
      token,
      body: {
        fullName: stu.fullName,
        email: stu.email,
        phone,
        department: dept,
        coreBranch,
        admissionYear,
        academicYear: acadYear,
        semester: sem,
        section,
        entryType,
        password: stu.temporaryPassword,
      },
    });

    if (res.ok) {
      stats.studentsSynced++;
      const apiUsn = res.data?.credentials?.username;
      const apiPass = res.data?.credentials?.temporaryPassword;
      if (apiUsn !== stu.username || apiPass !== stu.temporaryPassword) {
        studentSyncLog.push({
          csvUsername: stu.username,
          apiUsername: apiUsn,
          email: stu.email,
          department: dept,
          temporaryPassword: apiPass,
        });
      }
    } else if (res.status === 409) {
      stats.studentsSkippedConflict++;
    } else {
      stats.studentsFailed++;
      if (stats.studentsFailed <= 5) {
        console.warn(`[Student] Failed ${stu.username}: ${res.status} ${res.data?.error}`);
      }
    }
  });

  if (studentSyncLog.length > 0) {
    await fsp.writeFile(
      path.join(CREDENTIALS_DIR, 'student_sync_log.json'),
      JSON.stringify(studentSyncLog, null, 2),
      'utf8'
    );
  }
  console.log(`[Students] Synced: ${stats.studentsSynced}, Conflicts/Existing: ${stats.studentsSkippedConflict}, Failed: ${stats.studentsFailed}`);

  // 5. Scraped College Metadata (POST /api/v1/college-info)
  const sectionMappings = dataMap.backend_mappings?.college_info?.section_mappings || [];
  console.log(`[CollegeInfo] Upserting ${sectionMappings.length} metadata sections...`);
  for (const mapping of sectionMappings) {
    const csvFullPath = path.join(RLJIT_DATA_ROOT, mapping.csv);
    if (!fs.existsSync(csvFullPath)) continue;
    const records = parseCSV(await fsp.readFile(csvFullPath, 'utf8'));
    const res = await apiRequest('/college-info', {
      method: 'POST',
      token,
      body: {
        section_key: mapping.section_key,
        title: mapping.section_key.replace(/_/g, ' '),
        content: {
          source_csv: mapping.csv,
          row_count: records.length,
          rows: records,
        },
        source_url: records[0]?.source_url || 'https://rljit.in',
      },
    });
    if (res.ok) {
      stats.collegeMetadata++;
    } else {
      console.warn(`[CollegeInfo] Failed ${mapping.section_key}: ${res.status} ${res.data?.error}`);
    }
  }

  // 6. RBAC Documents (POST /api/v1/documents)
  const manifestRows = parseCSV(
    await fsp.readFile(path.join(RLJIT_DATA_ROOT, 'rljit_download_manifest.csv'), 'utf8')
  );
  const docIndexRows = parseCSV(
    await fsp.readFile(path.join(RLJIT_DATA_ROOT, 'rljit_data', 'rljit_downloadable_documents.csv'), 'utf8')
  );
  const docIndexByUrl = new Map(docIndexRows.map((r) => [r.file_url, r]));

  // Check existing documents to avoid duplicates on re-run
  const existingDocsRes = await apiRequest('/documents?limit=1000', { token });
  const existingFileSet = new Set(
    (existingDocsRes.data?.documents || []).map((d) => `${d.file_name}::${d.access_tier}`)
  );

  const docsToRegister = [];
  const ALLOWED_EXTS = new Set(['.pdf', '.txt', '.md', '.csv', '.png', '.jpg', '.jpeg', '.webp']);

  for (const row of manifestRows) {
    if (row.status !== 'downloaded' || !row.local_path) continue;
    const ext = path.extname(row.local_path).toLowerCase();
    if (!ALLOWED_EXTS.has(ext)) {
      stats.documentsSkippedUnsupported++;
      continue;
    }
    const fileName = path.basename(row.local_path);
    const accessTier = classifyDocumentTier(row.local_path);
    if (existingFileSet.has(`${fileName}::${accessTier}`)) {
      stats.documentsSkippedExisting++;
      continue;
    }
    const meta = docIndexByUrl.get(row.original_url) || {};
    const title = (meta.link_text && meta.link_text !== 'View Document' && meta.link_text !== 'Click Here to View More Details')
      ? meta.link_text
      : fileName.replace(/_/g, ' ').replace(/\.[^.]+$/, '');

    docsToRegister.push({
      title: title.slice(0, 255),
      description: `Source: ${row.original_url}`,
      category: extractDocCategory(row.local_path, meta.likely_category),
      department: extractDocDepartment(row.local_path),
      access_tier: accessTier,
      file_name: fileName.slice(0, 255),
      mime_type: ext === '.pdf' ? 'application/pdf' : 'text/plain',
      file_size: parseInt(row.file_size_bytes || '0', 10) || 0,
      storage_path: `rljit_data/${row.local_path.replace(/\\/g, '/')}`,
    });
  }

  console.log(`[Documents] Registering ${docsToRegister.length} documents via POST /api/v1/documents...`);
  await runInBatches(docsToRegister, BATCH_SIZE, async (doc) => {
    const res = await apiRequest('/documents', {
      method: 'POST',
      token,
      body: doc,
    });
    if (res.ok) {
      stats.documentsPopulated++;
    } else {
      console.warn(`[Documents] Failed ${doc.file_name}: ${res.status} ${res.data?.error}`);
    }
  });

  console.log('\n=== POPULATION SUMMARY ===');
  console.log(JSON.stringify(stats, null, 2));
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
