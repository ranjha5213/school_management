import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Save, GraduationCap } from 'lucide-react';
import Modal from './Modal';
import Button from './Button';
import Input from './Input';
import PasswordInput from './PasswordInput';
import { teachersApi } from '../api/endpoints';
import { normalizeEmail, validateEmail } from '../utils/emailValidator';
import { normalizePkPhone, validatePkPhoneField } from '../utils/pkPhone';

const EMPTY_ERRORS = {
  name: '',
  email: '',
  phone: '',
  password: '',
  salary: '',
};

export default function AddTeacherModal({ mode = 'create', initial = null, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: initial?.name || '',
    email: initial?.email || '',
    phone: initial?.phone || '',
    password: '',
    employee_code: initial?.employee_code || '',
    department_id: initial?.department_id || '',
    qualification: initial?.qualification || '',
    join_date: initial?.join_date || '',
    // salary_cents is the DB column; display in rupees for the user.
    // Convert back to cents on save.
    salary:
      initial?.salary_cents != null && initial.salary_cents !== ''
        ? initial.salary_cents / 100
        : '',
  });
  const [errors, setErrors] = useState(EMPTY_ERRORS);
  const [departments, setDepartments] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    teachersApi.departments().then(setDepartments).catch(() => setDepartments([]));
  }, []);

  const validateSalary = (rawValue) => {
    if (rawValue === '' || rawValue === null || rawValue === undefined) return '';
    const num = Number(rawValue);
    if (!Number.isFinite(num) || num < 0) return 'Enter a valid non-negative salary';
    return '';
  };

  const validatePassword = (rawValue) => {
    if (mode !== 'create' || !rawValue) return '';
    return rawValue.length < 6 ? 'Password must be at least 6 characters' : '';
  };

  const onChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));

    if (name === 'name') {
      setErrors((prev) => ({ ...prev, name: value.trim() ? '' : 'Name is required' }));
    } else if (name === 'email') {
      setErrors((prev) => ({ ...prev, email: validateEmail(value, { required: true }) }));
    } else if (name === 'phone') {
      setErrors((prev) => ({
        ...prev,
        phone: validatePkPhoneField(value, { required: false }),
      }));
    } else if (name === 'password') {
      setErrors((prev) => ({ ...prev, password: validatePassword(value) }));
    } else if (name === 'salary') {
      setErrors((prev) => ({ ...prev, salary: validateSalary(value) }));
    }
  };

  const submit = async (e) => {
    e.preventDefault();

    const trimmedName = form.name.trim();
    const nextErrors = {
      name: trimmedName ? '' : 'Name is required',
      email: validateEmail(form.email, { required: true }),
      phone: validatePkPhoneField(form.phone, { required: false }),
      password: validatePassword(form.password),
      salary: validateSalary(form.salary),
    };
    setErrors(nextErrors);

    if (nextErrors.name) return toast.error(nextErrors.name);
    if (nextErrors.email) return toast.error(nextErrors.email);
    if (nextErrors.phone) return toast.error('Please fix invalid Pakistani phone number');
    if (nextErrors.password) return toast.error(nextErrors.password);
    if (nextErrors.salary) return toast.error(nextErrors.salary);

    const trimmedPhone = String(form.phone ?? '').trim();
    const normalizedPhone = trimmedPhone ? normalizePkPhone(trimmedPhone) : null;

    setSaving(true);
    try {
      const payload = {
        name: trimmedName,
        email: normalizeEmail(form.email),
        phone: normalizedPhone,
        employee_code: form.employee_code.trim() || null,
        department_id: form.department_id ? Number(form.department_id) : null,
        qualification: form.qualification.trim() || null,
        join_date: form.join_date || null,
        salary_cents:
          form.salary === '' || form.salary == null
            ? undefined
            : Math.round(Number(form.salary) * 100),
      };
      if (mode === 'create' && form.password) payload.password = form.password;

      if (mode === 'create') {
        const res = await teachersApi.create(payload);
        toast.success(`Added ${res?.name || 'teacher'} (${res?.employee_code || ''})`);
      } else {
        await teachersApi.update(initial.id, payload);
        toast.success('Teacher updated');
      }
      onSaved?.();
    } catch (e2) {
      toast.error(e2.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={mode === 'create' ? 'Add Teacher' : 'Edit Teacher'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={saving} icon={Save}>
            {mode === 'create' ? 'Add Teacher' : 'Save'}
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Input
              label="Full name *"
              name="name"
              value={form.name}
              onChange={onChange}
              error={errors.name}
            />
            {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
          </div>
          <div>
            <Input
              label="Email *"
              name="email"
              type="email"
              value={form.email}
              onChange={onChange}
              error={errors.email}
            />
            {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Input
              label="Phone"
              name="phone"
              type="tel"
              value={form.phone}
              onChange={onChange}
              placeholder="03XX-XXXXXXX"
              error={errors.phone}
            />
            {errors.phone && <p className="mt-1 text-xs text-red-600">{errors.phone}</p>}
          </div>
          <Input
            label="Employee code (auto if blank)"
            name="employee_code"
            value={form.employee_code}
            onChange={onChange}
          />
        </div>

        {mode === 'create' && (
          <div>
            <PasswordInput
              label="Password (optional — default: changeme123)"
              name="password"
              value={form.password}
              onChange={onChange}
              error={errors.password}
            />
            {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password}</p>}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label">Department</label>
            <select name="department_id" value={form.department_id} onChange={onChange} className="input">
              <option value="">—</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.department_name}</option>
              ))}
            </select>
          </div>
          <Input
            label="Qualification"
            name="qualification"
            value={form.qualification}
            onChange={onChange}
            placeholder="e.g. M.Sc Math"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="Join date" name="join_date" type="date" value={form.join_date} onChange={onChange} />
          <div>
            <Input
              label="Salary"
              name="salary"
              type="number"
              min="0"
              step="0.01"
              value={form.salary}
              onChange={onChange}
              placeholder="0"
              error={errors.salary}
            />
            {errors.salary && <p className="mt-1 text-xs text-red-600">{errors.salary}</p>}
          </div>
        </div>

        <div className="text-xs text-slate-500 flex items-center gap-1.5 pt-1">
          <GraduationCap className="w-3.5 h-3.5" />
          {mode === 'create'
            ? 'Teacher is created active — can log in immediately.'
            : 'Only fill in fields you want to change.'}
        </div>
      </form>
    </Modal>
  );
}