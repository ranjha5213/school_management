const { apiResponse } = require('./helpers');
const { all, get } = require('../config/database');

const getStudentScope = async (user) => {
  if (!user) return { unrestricted: false, studentIds: [] };
  if (['admin', 'teacher', 'accountant'].includes(user.role)) {
    return { unrestricted: true, studentIds: null };
  }

  if (user.role === 'student') {
    const student = await get(
      'SELECT id FROM students WHERE user_id = ?',
      [user.id]
    );
    return { unrestricted: false, studentIds: student ? [student.id] : [] };
  }

  if (user.role === 'parent') {
    const children = await all(
      'SELECT student_id FROM parent_students WHERE parent_user_id = ?',
      [user.id]
    );
    return { unrestricted: false, studentIds: children.map((row) => row.student_id) };
  }

  return { unrestricted: false, studentIds: [] };
};

const hasStudentAccess = async (user, studentId) => {
  const targetId = Number(studentId);
  if (!Number.isInteger(targetId) || targetId < 1) return false;

  const scope = await getStudentScope(user);
  return scope.unrestricted || scope.studentIds.includes(targetId);
};

const requireStudentAccess = (paramName = 'studentId') => async (req, res, next) => {
  const user = req.user;
  if (!user) return apiResponse(res, 401, false, 'Unauthorized');

  try {
    if (await hasStudentAccess(user, req.params[paramName])) return next();
    return apiResponse(res, 403, false, 'Forbidden');
  } catch (err) {
    return next(err);
  }
};

module.exports = { getStudentScope, hasStudentAccess, requireStudentAccess };
