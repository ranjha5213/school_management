const express = require('express');
const c = require('../controllers/reportController');
const { authenticate, authorize } = require('../middleware/auth');
const { requireStudentAccess } = require('../utils/policies');

const router = express.Router();
router.use(authenticate);

router.get('/dashboard', c.dashboard);
router.get('/attendance', authorize('admin', 'teacher'), c.attendanceReport);
router.get('/student/:studentId/report-card.pdf',
  authorize('admin', 'teacher', 'parent', 'student'),
  requireStudentAccess('studentId'),
  c.downloadReportCardPdf);
router.get('/student/:studentId/report-card',
  authorize('admin', 'teacher', 'parent', 'student'),
  requireStudentAccess('studentId'),
  c.studentReportCard);

module.exports = router;
