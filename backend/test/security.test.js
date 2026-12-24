const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'school-management-test-'));
process.env.DB_PATH = path.join(testDir, 'test.db');
process.env.BACKUP_DIR = path.join(testDir, 'backups');
process.env.JWT_SECRET = 'school-management-test-secret-at-least-32-bytes';

const { close, exec } = require('../config/database');
const { getStudentScope, hasStudentAccess } = require('../utils/policies');
const app = require('express')();
app.use('/api', require('../routes/donationLedgerRoutes'));
app.use('/api/fees', require('../routes/fees'));
app.use('/api/reports', require('../routes/reports'));
app.use('/api/exams', require('../routes/exams'));

let server;

const request = (urlPath, token) => new Promise((resolve, reject) => {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const req = http.request({
    hostname: '127.0.0.1',
    port: server.address().port,
    path: urlPath,
    method: 'GET',
    headers,
  }, (res) => {
    const chunks = [];
    res.on('data', (chunk) => chunks.push(chunk));
    res.on('end', () => resolve({
      status: res.statusCode,
      body: Buffer.concat(chunks).toString(),
    }));
  });
  req.on('error', reject);
  req.end();
});

test('create isolated authorization fixtures', async () => {
  await exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, role TEXT, name TEXT, email TEXT);
    CREATE TABLE teachers (user_id INTEGER, permissions TEXT);
    CREATE TABLE students (
      id INTEGER PRIMARY KEY, user_id INTEGER, admission_number TEXT,
      roll_number TEXT, section_id INTEGER
    );
    CREATE TABLE parent_students (parent_user_id INTEGER, student_id INTEGER);
    CREATE TABLE classes (id INTEGER PRIMARY KEY, class_name TEXT);
    CREATE TABLE sections (id INTEGER PRIMARY KEY, section_name TEXT, class_id INTEGER);
    CREATE TABLE invoices (
      id INTEGER PRIMARY KEY, student_id INTEGER, invoice_number TEXT,
      amount_cents INTEGER, total_cents INTEGER, due_date TEXT,
      status TEXT, created_at TEXT
    );
    CREATE TABLE payments (
      id INTEGER PRIMARY KEY, invoice_id INTEGER, amount_paid_cents INTEGER,
      payment_method TEXT, paid_by INTEGER, notes TEXT, paid_at TEXT
    );
    INSERT INTO users VALUES
      (1, 'accountant', 'Accountant', 'accountant@test.invalid'),
      (2, 'student', 'Student', 'student@test.invalid'),
      (3, 'parent', 'Parent', 'parent@test.invalid'),
      (4, 'student', 'Other Student', 'other@test.invalid');
    INSERT INTO students VALUES
      (10, 2, 'ADM-10', '10', NULL),
      (11, 4, 'ADM-11', '11', NULL);
    INSERT INTO parent_students VALUES (3, 10);
    INSERT INTO invoices VALUES
      (501, 10, 'INV-501', 10000, 10000, NULL, 'unpaid', CURRENT_TIMESTAMP),
      (502, 11, 'INV-502', 20000, 20000, NULL, 'unpaid', CURRENT_TIMESTAMP);
  `);

  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
});

test('students and parents can only access their linked student records', async () => {
  const studentScope = await getStudentScope({ id: 2, role: 'student' });
  const parentScope = await getStudentScope({ id: 3, role: 'parent' });

  assert.deepEqual(studentScope.studentIds, [10]);
  assert.equal(await hasStudentAccess({ id: 2, role: 'student' }, 10), true);
  assert.equal(await hasStudentAccess({ id: 2, role: 'student' }, 11), false);
  assert.deepEqual(parentScope.studentIds, [10]);
  assert.equal(await hasStudentAccess({ id: 3, role: 'parent' }, 10), true);
  assert.equal(await hasStudentAccess({ id: 3, role: 'parent' }, 11), false);
});

test('donation endpoints require authentication and permit accountants', async () => {
  const unauthenticated = await request('/api/ledger');
  assert.equal(unauthenticated.status, 401);

  const { sign } = require('../utils/jwt');
  const token = sign({ id: 1 });
  const authenticated = await request('/api/ledger', token);
  assert.equal(authenticated.status, 200);
  assert.deepEqual(JSON.parse(authenticated.body).entries, []);

  const studentToken = sign({ id: 2 });
  const forbidden = await request('/api/ledger', studentToken);
  assert.equal(forbidden.status, 403);
});

test('students and parents cannot read another student invoices or report cards', async () => {
  const { sign } = require('../utils/jwt');
  const studentToken = sign({ id: 2 });
  const parentToken = sign({ id: 3 });

  const ownInvoice = await request('/api/fees/invoices/501', studentToken);
  assert.equal(ownInvoice.status, 200, ownInvoice.body);

  const otherInvoice = await request('/api/fees/invoices/502', studentToken);
  assert.equal(otherInvoice.status, 403);

  const invoiceList = await request('/api/fees/invoices', studentToken);
  assert.equal(invoiceList.status, 200);
  assert.deepEqual(JSON.parse(invoiceList.body).data.map((invoice) => invoice.id), [501]);

  const otherChildInvoice = await request('/api/fees/invoices/502', parentToken);
  assert.equal(otherChildInvoice.status, 403);

  const otherStudentReport = await request(
    '/api/reports/student/11/report-card',
    studentToken
  );
  assert.equal(otherStudentReport.status, 403);

  const otherStudentMarks = await request('/api/exams/student/11', studentToken);
  assert.equal(otherStudentMarks.status, 403);
});

test.after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  await close();
  fs.rmSync(testDir, { recursive: true, force: true });
});
