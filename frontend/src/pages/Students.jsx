import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, Search, UserPlus, Trash2, Edit } from 'lucide-react';
import toast from 'react-hot-toast';
import Card from '../components/Card';
import Loader from '../components/Loader';
import Empty from '../components/Empty';
import ConfirmDelete from '../components/ConfirmDelete';
import AddStudentModal from '../components/AddStudentModal';
import PrintHeader from '../components/PrintHeader';
import PrintShare from '../components/PrintShare';
import { studentsApi, classesApi } from '../api/endpoints';
import { normalizePkPhone, validatePkPhoneField } from '../utils/pkPhone';
import { normalizeEmail, validateEmail } from '../utils/emailValidator';

const STATUS_OPTIONS = [
  { value: 'active',      label: 'Active',      is_active: 1 },
  { value: 'suspended',   label: 'Suspended',   is_active: 0 },
  { value: 'graduated',   label: 'Graduated',   is_active: 0 },
  { value: 'transferred', label: 'Transferred', is_active: 0 },
  { value: 'withdrawn',   label: 'Withdrawn',   is_active: 0 },
];

const EMPTY_EDIT_ERRORS = {
  email: '',
  phone: '',
  guardian_phone: '',
};

export default function Students() {
  const nav = useNavigate();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');

  const [sections, setSections] = useState([]);
  const [selectedSectionId, setSelectedSectionId] = useState('');

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState(null);
  const [editErrors, setEditErrors] = useState(EMPTY_EDIT_ERRORS);
  const [deletingId, setDeletingId] = useState(null);

  const fetchStudents = () => {
    setLoading(true);
    studentsApi
      .list()
      .then((d) => setRows(d || []))
      .catch((err) => toast.error(err.message || 'Failed to load students'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchStudents();

    classesApi
      .list()
      .then(async (classList) => {
        const allSections = [];
        if (classList) {
          for (const cls of classList) {
            const secs = await classesApi.sections(cls.id).catch(() => []);
            allSections.push(
              ...(secs || []).map((s) => ({
                ...s,
                className: cls.class_name,
                name: s.section_name,
              }))
            );
          }
        }
        setSections(allSections);
        if (allSections.length > 0) setSelectedSectionId(allSections[0].id);
      })
      .catch(() => {});
  }, []);

  const closeEditModal = () => {
    setEditingStudent(null);
    setEditErrors(EMPTY_EDIT_ERRORS);
  };

  const openEditModal = (student) => {
    setEditErrors(EMPTY_EDIT_ERRORS);
    setEditingStudent({ ...student });
  };

  const handleEditFieldChange = (field, value) => {
    setEditingStudent((prev) => ({ ...prev, [field]: value }));

    if (field === 'email') {
      setEditErrors((prev) => ({
        ...prev,
        email: validateEmail(value, { required: false }),
      }));
    } else if (field === 'phone' || field === 'guardian_phone') {
      setEditErrors((prev) => ({
        ...prev,
        [field]: validatePkPhoneField(value, { required: false }),
      }));
    }
  };

  const handleDelete = async () => {
    if (!deletingId) return;
    try {
      await studentsApi.remove(deletingId);
      toast.success('Student removed successfully');
      setRows(rows.filter((r) => r.id !== deletingId));
      setDeletingId(null);
    } catch (err) {
      toast.error(err.message || 'Failed to delete student');
    }
  };

  const handleUpdateSubmit = async (e) => {
    e.preventDefault();
    const s = editingStudent;
    if (!s) return;

    const trimmedName = (s.student_name || s.name || '').trim();
    if (!trimmedName) {
      toast.error('Name required');
      return;
    }

    const emailErr = validateEmail(s.email, { required: false });
    const phoneErr = validatePkPhoneField(s.phone, { required: false });
    const guardianPhoneErr = validatePkPhoneField(s.guardian_phone, { required: false });

    const nextErrors = {
      email: emailErr,
      phone: phoneErr,
      guardian_phone: guardianPhoneErr,
    };
    setEditErrors(nextErrors);

    if (emailErr) {
      toast.error(emailErr);
      return;
    }
    if (phoneErr || guardianPhoneErr) {
      toast.error('Please fix invalid Pakistani phone number(s)');
      return;
    }

    const hasEmailInput = Boolean(s.email && String(s.email).trim());
    const hasPhoneInput = Boolean(s.phone && String(s.phone).trim());
    const hasGuardianPhoneInput = Boolean(s.guardian_phone && String(s.guardian_phone).trim());

    const normalizedPhone = hasPhoneInput ? normalizePkPhone(s.phone) : '';
    const normalizedGuardianPhone = hasGuardianPhoneInput
      ? normalizePkPhone(s.guardian_phone)
      : '';

    try {
      const payload = {
        name: trimmedName,
        email: hasEmailInput ? normalizeEmail(s.email) : undefined,
        phone:
          s.phone === ''
            ? null
            : s.phone !== undefined
              ? normalizedPhone
              : undefined,
        roll_number: s.roll_number ?? undefined,
        gender: s.gender || undefined,
        dob: s.dob || undefined,
        guardian_name: s.guardian_name || undefined,
        guardian_phone:
          s.guardian_phone === ''
            ? null
            : s.guardian_phone !== undefined
              ? normalizedGuardianPhone
              : undefined,
        guardian_name_en: s.guardian_name_en || undefined,
        name_en: s.name_en || undefined,
      };
      await studentsApi.update(s.id, payload);
      toast.success('Student updated successfully');
      closeEditModal();
      fetchStudents();
    } catch (err) {
      toast.error(err.message || 'Failed to update student');
    }
  };

  const handleStatusChange = async (student, newStatus) => {
    if (!newStatus || newStatus === student.status) return;

    const label =
      STATUS_OPTIONS.find((o) => o.value === newStatus)?.label || newStatus;
    if (!window.confirm(`Set ${student.student_name} to "${label}"?`)) return;

    try {
      if (newStatus === 'suspended') {
        await studentsApi.suspend(student.id);
      } else if (newStatus === 'active' && student.status === 'suspended') {
        await studentsApi.readmit(student.id);
      } else {
        const opt = STATUS_OPTIONS.find((o) => o.value === newStatus);
        await studentsApi.update(student.id, {
          status: newStatus,
          is_active: opt?.is_active ?? 0,
        });
      }
      toast.success(`Status updated to ${label}`);
      fetchStudents();
    } catch (err) {
      toast.error(err.message || 'Failed to update status');
    }
  };

  const filtered = q
    ? rows.filter(
        (r) =>
          r.student_name?.toLowerCase().includes(q.toLowerCase()) ||
          r.admission_number?.toLowerCase().includes(q.toLowerCase())
      )
    : rows;

  const currentSectionName = (() => {
    const sec = sections.find((s) => s.id === selectedSectionId);
    return sec ? `${sec.className} - ${sec.section_name}` : 'General';
  })();

  return (
    <div className="space-y-4 animate-fade-in print-container">
      <PrintHeader title="Student Directory" subtitle="All Registered Students" />

      <Card className="p-5">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-3">
          <h3 className="font-semibold flex items-center gap-2">
            <Users className="w-4 h-4 text-brand-600" /> Students ({filtered.length})
          </h3>

          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            <PrintShare title="Student Directory" text="Here is the full student list." />

            <select
              value={selectedSectionId}
              onChange={(e) => setSelectedSectionId(e.target.value)}
              className="input text-sm py-1.5 w-auto no-print"
            >
              <option value="">Select Section for New Student</option>
              {sections.map((sec) => (
                <option key={sec.id} value={sec.id}>
                  {sec.className} - {sec.name}
                </option>
              ))}
            </select>

            <button
              onClick={() => {
                if (!selectedSectionId) {
                  toast.error('Please select a section first');
                  return;
                }
                setIsAddOpen(true);
              }}
              className="btn btn-primary flex items-center gap-1.5 text-sm whitespace-nowrap no-print"
            >
              <UserPlus className="w-4 h-4" /> Add Student
            </button>
          </div>
        </div>

        <div className="relative mb-3 no-print">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter by name or admission #"
            className="input pl-9"
          />
        </div>

        {loading ? (
          <Loader />
        ) : filtered.length === 0 ? (
          <Empty title="No students" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800">
                <tr>
                  <th className="text-left p-3">Name</th>
                  <th className="text-left p-3">Email</th>
                  <th className="text-left p-3">Phone</th>
                  <th className="text-left p-3">Admission #</th>
                  <th className="text-left p-3">Roll</th>
                  <th className="text-left p-3">Class</th>
                  <th className="text-left p-3">Status</th>
                  <th className="text-right p-3 no-print">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {filtered.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => nav(`/students/${r.id}`)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td className="p-3 font-medium">{r.student_name}</td>
                    <td className="p-3 text-slate-500">{r.email || '—'}</td>
                    <td className="p-3 text-slate-500">{r.phone || '—'}</td>
                    <td className="p-3 font-mono text-xs">{r.admission_number}</td>
                    <td className="p-3">{r.roll_number || '—'}</td>
                    <td className="p-3 text-slate-500">
                      {r.class_name} · {r.section_name}
                    </td>

                    <td className="p-3" onClick={(e) => e.stopPropagation()}>
                      <select
                        value={r.status || 'active'}
                        onChange={(e) => handleStatusChange(r, e.target.value)}
                        className={`text-xs rounded-full px-2 py-1 font-medium capitalize border-0 cursor-pointer no-print ${
                          r.status === 'suspended'
                            ? 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300'
                            : r.status === 'graduated'
                            ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300'
                            : r.status === 'transferred' || r.status === 'withdrawn'
                            ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                        }`}
                      >
                        {STATUS_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      <span className="hidden print:inline text-xs capitalize">
                        {r.status || 'active'}
                      </span>
                    </td>

                    <td
                      className="p-3 text-right space-x-1 no-print"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => openEditModal(r)}
                        className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-800 rounded"
                        title="Edit Student"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setDeletingId(r.id)}
                        className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-slate-800 rounded"
                        title="Remove Student"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {isAddOpen && selectedSectionId && (
        <AddStudentModal
          sectionId={selectedSectionId}
          sectionName={currentSectionName}
          onClose={() => setIsAddOpen(false)}
          onSaved={() => {
            setIsAddOpen(false);
            fetchStudents();
          }}
        />
      )}

      {editingStudent && (
        <div className="fixed inset-0 bg-black/50 flex items-start sm:items-center justify-center z-50 p-4 overflow-y-auto no-print">
          <form
            onSubmit={handleUpdateSubmit}
            className="bg-white dark:bg-slate-900 rounded-lg p-6 w-full max-w-2xl space-y-4 shadow-xl my-8"
            noValidate
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Edit Student</h3>
              <button
                type="button"
                onClick={closeEditModal}
                className="text-slate-400 hover:text-slate-600 text-xl leading-none"
              >
                ×
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Name (English) *</label>
                <input
                  type="text"
                  value={editingStudent.student_name || ''}
                  onChange={(e) => handleEditFieldChange('student_name', e.target.value)}
                  className="input w-full"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Name (Urdu)</label>
                <input
                  type="text"
                  value={editingStudent.name_en || ''}
                  onChange={(e) => handleEditFieldChange('name_en', e.target.value)}
                  className="input w-full"
                  dir="rtl"
                  placeholder="اختیاری"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Email</label>
                <input
                  type="email"
                  value={editingStudent.email || ''}
                  onChange={(e) => handleEditFieldChange('email', e.target.value)}
                  className={`input w-full ${
                    editErrors.email ? 'border-red-500 focus:ring-red-500' : ''
                  }`}
                  aria-invalid={Boolean(editErrors.email)}
                />
                {editErrors.email && (
                  <p className="mt-1 text-xs text-red-600">{editErrors.email}</p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Phone</label>
                <input
                  type="tel"
                  value={editingStudent.phone || ''}
                  onChange={(e) => handleEditFieldChange('phone', e.target.value)}
                  className={`input w-full ${
                    editErrors.phone ? 'border-red-500 focus:ring-red-500' : ''
                  }`}
                  placeholder="03XX-XXXXXXX"
                  inputMode="tel"
                  aria-invalid={Boolean(editErrors.phone)}
                />
                {editErrors.phone && (
                  <p className="mt-1 text-xs text-red-600">{editErrors.phone}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Admission #</label>
                <input
                  type="text"
                  value={editingStudent.admission_number || ''}
                  className="input w-full bg-slate-50 dark:bg-slate-800 text-slate-500"
                  readOnly
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Roll Number</label>
                <input
                  type="text"
                  value={editingStudent.roll_number || ''}
                  onChange={(e) => handleEditFieldChange('roll_number', e.target.value)}
                  className="input w-full"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Gender</label>
                <select
                  value={editingStudent.gender || ''}
                  onChange={(e) =>
                    handleEditFieldChange('gender', e.target.value || null)
                  }
                  className="input w-full"
                >
                  <option value="">—</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Date of Birth</label>
                <input
                  type="date"
                  value={(editingStudent.dob || '').slice(0, 10)}
                  onChange={(e) =>
                    handleEditFieldChange('dob', e.target.value || null)
                  }
                  className="input w-full"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Class · Section</label>
                <div className="input w-full bg-slate-50 dark:bg-slate-800 text-slate-500">
                  {editingStudent.class_name || '—'} · Section {editingStudent.section_name || '—'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Father / Guardian (English)
                </label>
                <input
                  type="text"
                  value={editingStudent.guardian_name_en || ''}
                  onChange={(e) =>
                    handleEditFieldChange('guardian_name_en', e.target.value)
                  }
                  className="input w-full"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  Father / Guardian (Urdu)
                </label>
                <input
                  type="text"
                  value={editingStudent.guardian_name || ''}
                  onChange={(e) =>
                    handleEditFieldChange('guardian_name', e.target.value)
                  }
                  className="input w-full"
                  dir="rtl"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Guardian Phone</label>
              <input
                type="tel"
                value={editingStudent.guardian_phone || ''}
                onChange={(e) => handleEditFieldChange('guardian_phone', e.target.value)}
                className={`input w-full ${
                  editErrors.guardian_phone ? 'border-red-500 focus:ring-red-500' : ''
                }`}
                placeholder="03XX-XXXXXXX"
                inputMode="tel"
                aria-invalid={Boolean(editErrors.guardian_phone)}
              />
              {editErrors.guardian_phone && (
                <p className="mt-1 text-xs text-red-600">{editErrors.guardian_phone}</p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={closeEditModal}
                className="btn btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {deletingId && (
        <ConfirmDelete
          open={!!deletingId}
          onClose={() => setDeletingId(null)}
          onConfirm={handleDelete}
          title="Delete Student"
          message="Are you sure you want to remove this student? This action cannot be undone."
        />
      )}
    </div>
  );
}