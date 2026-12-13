import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ClipboardList, Plus, Pencil, Trash2, ChevronRight, ArrowLeft,
  User, Clock, BookOpen, CheckCircle2, XCircle, Save, Award,
  Upload, FileText, X, Filter,
} from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import Loader from '../components/Loader';
import Empty from '../components/Empty';
import Input from '../components/Input';
import Modal from '../components/Modal';
import ConfirmDelete from '../components/ConfirmDelete';
import { homeworkApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';

export default function Homework() {
  const { homeworkId } = useParams();
  return homeworkId
    ? <HomeworkDetail homeworkId={Number(homeworkId)} />
    : <HomeworkList />;
}

// ════════════════════════════════════════════════════════════

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
  if (isNaN(d)) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function dueBadge(due_date) {
  if (!due_date) return null;
  const today = new Date().toISOString().slice(0, 10);
  if (due_date < today) return { text: 'Overdue', cls: 'badge bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300' };
  if (due_date === today) return { text: 'Due today', cls: 'badge bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300' };
  return { text: `Due ${due_date}`, cls: 'badge badge-blue' };
}

function isHttpUrl(val) {
  return typeof val === 'string' && /^https?:\/\//i.test(val.trim());
}

const classLabel = (c) => c?.class_name || c?.name || '';
const sectionLabel = (s) => s?.section_name || s?.name || '';
const subjectLabel = (sub) => sub?.subject_name || sub?.name || '';

// ════════════════════════════════════════════════════════════
// LIST
// ════════════════════════════════════════════════════════════

function HomeworkList() {
  const nav = useNavigate();
  const { user } = useAuth();
  const canWrite = ['admin', 'teacher'].includes(user?.role);

  const [rows, setRows] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sections, setSections] = useState([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [modal, setModal] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const loadLookups = async () => {
    try {
      const [clsRes, secRes] = await Promise.allSettled([
        homeworkApi.classes(),
        homeworkApi.allSections(),
      ]);
      if (clsRes.status === 'fulfilled' && Array.isArray(clsRes.value)) {
        setClasses(clsRes.value);
      }
      if (secRes.status === 'fulfilled' && Array.isArray(secRes.value)) {
        setSections(secRes.value);
      }
    } catch {
      // Keep filters usable even if lookup endpoints are restricted
    }
  };

  const load = async (classId = selectedClassId, sectionId = selectedSectionId) => {
    setLoading(true);
    try {
      const params = {};
      if (classId) params.class_id = Number(classId);
      if (sectionId) params.section_id = Number(sectionId);
      const d = await homeworkApi.list(params);
      setRows(Array.isArray(d) ? d : []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      if (!cancelled) {
        loadLookups();
        load('', '');
      }
    }, 120);
    return () => { cancelled = true; clearTimeout(t); };
  }, []);

  const availableSections = useMemo(() => {
    if (!selectedClassId) return sections;
    return sections.filter((s) => String(s.class_id ?? s.classId ?? '') === String(selectedClassId));
  }, [sections, selectedClassId]);

  const handleClassChange = (e) => {
    const nextClass = e.target.value;
    setSelectedClassId(nextClass);
    setSelectedSectionId('');
    load(nextClass, '');
  };

  const handleSectionChange = (e) => {
    const nextSection = e.target.value;
    setSelectedSectionId(nextSection);
    load(selectedClassId, nextSection);
  };

  const handleDelete = async () => {
    try {
      await homeworkApi.remove(confirm.id);
      toast.success('Homework deleted');
      setConfirm(null);
      await load();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (selectedClassId && String(r.class_id ?? '') !== String(selectedClassId)) return false;
      if (selectedSectionId && String(r.section_id ?? '') !== String(selectedSectionId)) return false;
      if (!query) return true;
      return (
        (r.title || '').toLowerCase().includes(query) ||
        (r.teacher_name || '').toLowerCase().includes(query) ||
        (r.class_name || '').toLowerCase().includes(query) ||
        (r.section_name || '').toLowerCase().includes(query) ||
        (r.subject_name || '').toLowerCase().includes(query)
      );
    });
  }, [rows, q, selectedClassId, selectedSectionId]);

  return (
    <div className="space-y-4 animate-fade-in">
      <Card className="p-5">
        <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
          <h3 className="font-semibold flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-brand-600" /> Homework ({filtered.length})
          </h3>
          {canWrite && (
            <Button size="sm" icon={Plus} onClick={() => setModal({ mode: 'create' })}>
              New Homework
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search title, teacher, class, section…"
          />

          <div className="relative">
            <select
              value={selectedClassId}
              onChange={handleClassChange}
              className="input w-full"
              aria-label="Filter by class"
            >
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{classLabel(c)}</option>
              ))}
            </select>
          </div>

          <div className="flex gap-2">
            <select
              value={selectedSectionId}
              onChange={handleSectionChange}
              className="input w-full"
              aria-label="Filter by section"
              disabled={availableSections.length === 0 && !selectedSectionId}
            >
              <option value="">All Sections</option>
              {availableSections.map((s) => (
                <option key={s.id} value={s.id}>
                  {selectedClassId
                    ? sectionLabel(s)
                    : `${sectionLabel(s)}${s.class_name ? ` (${s.class_name})` : ''}`}
                </option>
              ))}
            </select>

            {(selectedClassId || selectedSectionId || q) && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setQ('');
                  setSelectedClassId('');
                  setSelectedSectionId('');
                  load('', '');
                }}
                title="Clear filters"
              >
                <Filter className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
        </div>

        <div className="mt-3">
          {loading ? (
            <Loader />
          ) : filtered.length === 0 ? (
            <Empty
              title="No homework found"
              hint={canWrite ? 'Click "New Homework" to post one or clear active filters' : null}
            />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-700">
              {filtered.map((h) => {
                const b = dueBadge(h.due_date);
                return (
                  <div key={h.id} className="group relative">
                    <button
                      onClick={() => nav(`/homework/${h.id}`)}
                      className="w-full text-left py-3 pr-20 px-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded transition"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-lg bg-brand-50 dark:bg-brand-500/10 flex items-center justify-center shrink-0">
                          <BookOpen className="w-4 h-4 text-brand-600" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-medium flex items-center gap-2 flex-wrap">
                            <span>{h.title}</span>
                            {b && <span className={b.cls}>{b.text}</span>}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap gap-2">
                            {h.class_name && <span>{h.class_name}</span>}
                            {h.section_name && <span>· Sec {h.section_name}</span>}
                            {h.subject_name && <span>· {h.subject_name}</span>}
                            {h.teacher_name && (
                              <span className="inline-flex items-center gap-1">
                                <User className="w-3 h-3" /> {h.teacher_name}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-3 flex-wrap">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              Posted {formatDateTime(h.created_at)}
                            </span>
                            {h.updated_at && (
                              <span>
                                Edited {formatDateTime(h.updated_at)}
                                {h.updated_by_name ? ` by ${h.updated_by_name}` : ''}
                              </span>
                            )}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                      </div>
                    </button>

                    {canWrite && (
                      <div className="absolute right-2 top-3 flex gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition">
                        <button
                          onClick={(e) => { e.stopPropagation(); setModal({ mode: 'edit', data: h }); }}
                          className="p-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-200"
                          title="Edit"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setConfirm({ id: h.id, name: h.title }); }}
                          className="p-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-500/10 text-red-600"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>

      {modal && (
        <HomeworkComposerModal
          mode={modal.mode}
          initial={modal.data}
          classes={classes}
          sections={sections}
          onClose={() => setModal(null)}
          onSaved={async (id) => {
            setModal(null);
            await load();
            if (modal.mode === 'create' && id) nav(`/homework/${id}`);
          }}
        />
      )}

      <ConfirmDelete
        open={!!confirm}
        title="Delete homework?"
        message={`"${confirm?.name || ''}" and all its submissions will be removed.`}
        onClose={() => setConfirm(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}

// ════════════════════════════════════════════════════════════
// CREATE / EDIT MODAL (Class + Section + Subject + File Picker)
// ════════════════════════════════════════════════════════════

function HomeworkComposerModal({ mode, initial, classes, sections, onClose, onSaved }) {
  const fileInputRef = useRef(null);

  const [title, setTitle] = useState(initial?.title || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [classId, setClassId] = useState(initial?.class_id ? String(initial.class_id) : '');
  const [sectionId, setSectionId] = useState(initial?.section_id ? String(initial.section_id) : '');
  const [subjectId, setSubjectId] = useState(initial?.subject_id ? String(initial.subject_id) : '');
  const [dueDate, setDueDate] = useState(initial?.due_date ? String(initial.due_date).slice(0, 10) : '');
  const [attachmentUrl, setAttachmentUrl] = useState(initial?.attachment_url || '');
  const [selectedFile, setSelectedFile] = useState(null);
  const [classSections, setClassSections] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const filteredSections = useMemo(() => {
    if (!classId) return sections;
    if (classSections.length > 0) return classSections;
    return sections.filter((s) => String(s.class_id ?? s.classId ?? '') === String(classId));
  }, [sections, classSections, classId]);

  useEffect(() => {
    let active = true;
    if (!classId) {
      setClassSections([]);
      return () => { active = false; };
    }
    homeworkApi.sections(classId)
      .then((list) => {
        if (!active) return;
        setClassSections(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (active) setClassSections([]);
      });
    return () => { active = false; };
  }, [classId]);

  useEffect(() => {
    let active = true;
    const loadSubjects = async () => {
      try {
        if (sectionId) {
          const secSubs = await homeworkApi.subjectsForSection(sectionId);
          if (!active) return;
          if (Array.isArray(secSubs) && secSubs.length > 0) {
            setSubjects(secSubs);
            return;
          }
        }
        const fallback = await homeworkApi.subjects(classId ? { class_id: Number(classId) } : undefined);
        if (!active) return;
        setSubjects(Array.isArray(fallback) ? fallback : []);
      } catch {
        if (active) setSubjects([]);
      }
    };
    loadSubjects();
    return () => { active = false; };
  }, [classId, sectionId]);

  const handleFilePicked = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    setUploading(true);
    try {
      const data = await homeworkApi.uploadAttachment(file);
      const uploadedUrl = data?.url || data?.path || '';
      if (uploadedUrl) {
        setAttachmentUrl(uploadedUrl);
        toast.success(`Attached "${file.name}"`);
      } else {
        setAttachmentUrl(file.name);
        toast('File selected; verify upload endpoint URL if needed.');
      }
    } catch (err) {
      setAttachmentUrl(file.name);
      toast.error(err?.response?.data?.message || 'Upload failed — kept local file name');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return toast.error('Title is required');
    if (!classId) return toast.error('Please select a class');

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        class_id: Number(classId),
        section_id: sectionId ? Number(sectionId) : null,
        subject_id: subjectId ? Number(subjectId) : null,
        due_date: dueDate || null,
        attachment_url: attachmentUrl.trim() || null,
      };

      if (mode === 'edit' && initial?.id) {
        await homeworkApi.update(initial.id, payload);
        toast.success('Homework updated');
        onSaved?.(initial.id);
      } else {
        const created = await homeworkApi.create(payload);
        toast.success('Homework created');
        onSaved?.(created?.id ?? created?.data?.id);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to save homework');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={mode === 'edit' ? 'Edit Homework' : 'New Homework'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSubmit} loading={saving || uploading} icon={Save}>
            {mode === 'edit' ? 'Save Changes' : 'Create Homework'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <Input
          label="Title *"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Chapter 4 Exercises"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label">Class *</label>
            <select
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value);
                setSectionId('');
                setSubjectId('');
              }}
              className="input w-full"
            >
              <option value="">Select class…</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{classLabel(c)}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">Section</label>
            <select
              value={sectionId}
              onChange={(e) => {
                setSectionId(e.target.value);
                setSubjectId('');
              }}
              className="input w-full"
            >
              <option value="">All sections / Optional</option>
              {filteredSections.map((s) => (
                <option key={s.id} value={s.id}>{sectionLabel(s)}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label">Subject</label>
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="input w-full"
            >
              <option value="">Optional</option>
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>{subjectLabel(sub)}</option>
              ))}
            </select>
          </div>

          <Input
            label="Due Date"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </div>

        <div>
          <label className="label">Attachment / File URL</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={attachmentUrl}
              onChange={(e) => setAttachmentUrl(e.target.value)}
              className="input flex-1"
              placeholder="Choose a file or paste URL…"
            />
            <input
              ref={fileInputRef}
              type="file"
              onChange={handleFilePicked}
              className="hidden"
            />
            <Button
              type="button"
              variant="secondary"
              icon={Upload}
              loading={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              Choose File
            </Button>
            {attachmentUrl && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setAttachmentUrl('');
                  setSelectedFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
                title="Clear attachment"
              >
                <X className="w-4 h-4" />
              </Button>
            )}
          </div>
          {selectedFile && (
            <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" />
              {selectedFile.name} ({Math.max(1, Math.round(selectedFile.size / 1024))} KB)
            </div>
          )}
        </div>

        <div>
          <label className="label">Instructions / Description</label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="input w-full"
            placeholder="Optional details for students…"
          />
        </div>
      </form>
    </Modal>
  );
}

// ════════════════════════════════════════════════════════════
// DETAIL
// ════════════════════════════════════════════════════════════

function HomeworkDetail({ homeworkId }) {
  const nav = useNavigate();
  const { user } = useAuth();
  const canWrite = ['admin', 'teacher'].includes(user?.role);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [gradeModal, setGradeModal] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const d = await homeworkApi.get(homeworkId);
      setData(d);
    } catch (e) {
      toast.error(e.message);
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [homeworkId]);

  if (loading) return <Loader />;
  if (!data?.homework) return <Card><Empty title="Homework not found" /></Card>;

  const { homework, roster = [] } = data;
  const submittedCount = roster.filter((r) => r.submitted).length;
  const b = dueBadge(homework.due_date);

  return (
    <div className="space-y-4 animate-fade-in">
      <button
        onClick={() => nav('/homework')}
        className="text-sm text-slate-500 hover:text-slate-800 dark:text-slate-300 dark:hover:text-white flex items-center gap-1"
      >
        <ArrowLeft className="w-4 h-4" /> Back to homework
      </button>

      <Card className="p-5">
        <div className="flex items-start justify-between flex-wrap gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold flex items-center gap-2 flex-wrap">
              <BookOpen className="w-5 h-5 text-brand-600" />
              {homework.title}
              {b && <span className={b.cls}>{b.text}</span>}
            </h2>
            <div className="text-sm text-slate-500 mt-1 flex flex-wrap gap-2">
              {homework.class_name && <span>{homework.class_name}</span>}
              {homework.section_name && <span>· Sec {homework.section_name}</span>}
              {homework.subject_name && <span>· {homework.subject_name}</span>}
            </div>

            <div className="text-xs text-slate-400 mt-2 flex flex-wrap gap-4">
              {homework.teacher_name && (
                <span className="flex items-center gap-1">
                  <User className="w-3 h-3" /> Posted by{' '}
                  <b className="text-slate-600 dark:text-slate-300">{homework.teacher_name}</b>
                </span>
              )}
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3" /> {formatDateTime(homework.created_at)}
              </span>
              {homework.updated_at && (
                <span>Edited {formatDateTime(homework.updated_at)}</span>
              )}
            </div>

            {homework.description && (
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-3 whitespace-pre-wrap">
                {homework.description}
              </p>
            )}

            {homework.attachment_url && (
              isHttpUrl(homework.attachment_url) ? (
                <a
                  href={homework.attachment_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-brand-600 hover:underline mt-2 inline-flex items-center gap-1"
                >
                  <FileText className="w-3.5 h-3.5" /> View attachment
                </a>
              ) : (
                <div className="text-xs text-slate-500 mt-2 inline-flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5" /> Attachment: {homework.attachment_url}
                </div>
              )
            )}
          </div>
        </div>

        {roster.length > 0 && (
          <div className="grid grid-cols-3 gap-2 mt-4">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
              <div className="text-xs uppercase text-slate-500">Roster</div>
              <div className="text-lg font-bold">{roster.length}</div>
            </div>
            <div className="p-3 rounded-xl bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-300">
              <div className="text-xs uppercase">Submitted</div>
              <div className="text-lg font-bold">{submittedCount}</div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300">
              <div className="text-xs uppercase">Pending</div>
              <div className="text-lg font-bold">{roster.length - submittedCount}</div>
            </div>
          </div>
        )}
      </Card>

      {roster.length === 0 ? (
        <Card><Empty title="No students in this class" /></Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800">
                <tr>
                  <th className="text-left p-3">Student</th>
                  <th className="text-left p-3">Status</th>
                  <th className="text-left p-3">Submitted at</th>
                  <th className="text-left p-3">Grade</th>
                  <th className="text-right p-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {roster.map((r) => (
                  <tr key={r.id}>
                    <td className="p-3">
                      <div className="font-medium text-sm">{r.student_name}</div>
                      <div className="text-xs text-slate-500">
                        {r.section_name || ''} · Roll {r.roll_number || '—'}
                      </div>
                    </td>
                    <td className="p-3">
                      {r.submitted ? (
                        <span className="text-green-600 text-xs font-medium inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Submitted
                        </span>
                      ) : (
                        <span className="text-red-500 text-xs font-medium inline-flex items-center gap-1">
                          <XCircle className="w-3.5 h-3.5" /> Pending
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-xs text-slate-500">
                      {r.submission?.submission_date
                        ? formatDateTime(r.submission.submission_date)
                        : '—'}
                    </td>
                    <td className="p-3">
                      {r.submission?.grade ? (
                        <span className="badge badge-blue">{r.submission.grade}</span>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      {canWrite && r.submitted && (
                        <button
                          onClick={() => setGradeModal({ student: r })}
                          className="text-xs text-brand-600 font-medium inline-flex items-center gap-1"
                        >
                          <Award className="w-3.5 h-3.5" /> Grade
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {gradeModal && (
        <GradeModal
          homeworkId={homeworkId}
          student={gradeModal.student}
          onClose={() => setGradeModal(null)}
          onSaved={async () => { setGradeModal(null); await load(); }}
        />
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════

function GradeModal({ homeworkId, student, onClose, onSaved }) {
  const [grade, setGrade] = useState(student.submission?.grade || '');
  const [remarks, setRemarks] = useState(student.submission?.remarks || '');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!grade.trim()) return toast.error('Grade required');
    setSaving(true);
    try {
      await homeworkApi.grade(homeworkId, {
        student_id: student.id,
        grade: grade.trim(),
        remarks: remarks.trim() || null,
      });
      toast.success('Graded');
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
      title={`Grade — ${student.student_name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={saving} icon={Save}>Save Grade</Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        <Input
          label="Grade *"
          value={grade}
          onChange={(e) => setGrade(e.target.value)}
          placeholder="A / B+ / 85 / Excellent"
        />
        <div>
          <label className="label">Remarks</label>
          <textarea
            rows={3}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            className="input w-full"
            placeholder="Optional feedback…"
          />
        </div>
      </form>
    </Modal>
  );
}