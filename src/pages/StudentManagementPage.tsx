import React, { useMemo, useState } from 'react';
import { Edit3, Eye, Plus, Search, Trash2, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { deleteStudent, saveStudent } from '../services/firestoreService';
import {
  ACADEMIC_YEARS,
  AcademicYear,
  AttendanceRecord,
  DEPARTMENTS,
  EventRegistration,
  StudentRecord,
} from '../types';
import { DIVISION_MAX_LENGTH, formatDivisionInput } from '../utils/validation';

interface StudentManagementPageProps {
  students: StudentRecord[];
  registrations: EventRegistration[];
  attendance: AttendanceRecord[];
  onRefresh: () => Promise<void>;
}

export function StudentManagementPage({
  students,
  registrations,
  attendance,
  onRefresh,
}: StudentManagementPageProps) {
  const { activeRole } = useAuth();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [profileStudent, setProfileStudent] = useState<StudentRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '',
    rollNumber: '',
    email: '',
    mobile: '',
    department: DEPARTMENTS[0],
    academicYear: ACADEMIC_YEARS[0] as AcademicYear,
    division: '',
  });

  const canManage = activeRole === 'admin';

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      const q = search.trim().toLowerCase();
      const matchesQ =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q);
      const matchesDept = departmentFilter === 'all' || s.department === departmentFilter;
      const matchesYear = yearFilter === 'all' || s.academicYear === yearFilter;
      return matchesQ && matchesDept && matchesYear;
    });
  }, [students, search, departmentFilter, yearFilter]);

  const openAddModal = () => {
    setEditingId(null);
    setForm({
      name: '',
      rollNumber: '',
      email: '',
      mobile: '',
      department: DEPARTMENTS[0],
      academicYear: ACADEMIC_YEARS[0],
      division: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (s: StudentRecord) => {
    setEditingId(s.id);
    setForm({
      name: s.name,
      rollNumber: s.rollNumber,
      email: s.email,
      mobile: s.mobile,
      department: s.department,
      academicYear: s.academicYear,
      division: s.division,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveStudent({
        id: editingId || undefined,
        ...form,
      });
      showToast(editingId ? 'Student record updated' : 'Student added to directory', 'success');
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      showToast('Failed to save student', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (s: StudentRecord) => {
    try {
      await deleteStudent(s.id);
      showToast(`Removed ${s.name} from directory`, 'info');
      await onRefresh();
    } catch (err) {
      showToast('Unable to remove student', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const studentProfileActivity = useMemo(() => {
    if (!profileStudent) return { regs: [], atts: [] };
    const matchKey = (uid: string, roll: string) =>
      uid === profileStudent.id ||
      uid === profileStudent.userId ||
      roll.toLowerCase() === profileStudent.rollNumber.toLowerCase();
    return {
      regs: registrations.filter((r) => matchKey(r.studentUid, r.rollNumber)),
      atts: attendance.filter((a) => matchKey(a.studentUid, a.rollNumber)),
    };
  }, [profileStudent, registrations, attendance]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Student Management</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Search student rosters, filter by department and academic year, and inspect participation profiles.
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Add New Student
          </button>
        )}
      </div>

      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student name or roll number..."
            className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <select
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="all">All Departments</option>
          {DEPARTMENTS.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="all">All Academic Years</option>
          {ACADEMIC_YEARS.map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {filteredStudents.length === 0 ? (
          <div className="p-12 text-center">
            <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="font-display text-base font-bold text-slate-900">No students match your filters</p>
            <p className="text-xs text-slate-500 mt-1">Try clearing filters or add a new student record.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Roll No.</th>
                  <th className="py-3 px-3">Student Name</th>
                  <th className="py-3 px-3">Department</th>
                  <th className="py-3 px-3">Year / Div</th>
                  <th className="py-3 px-3">Email & Mobile</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">{s.rollNumber}</td>
                    <td className="py-3 px-3 font-semibold text-slate-900">{s.name}</td>
                    <td className="py-3 px-3 text-slate-600">{s.department}</td>
                    <td className="py-3 px-3 text-slate-600">
                      {s.academicYear} · Div {s.division}
                    </td>
                    <td className="py-3 px-3 text-slate-600">
                      <div>{s.email}</div>
                      <div className="text-[11px] text-slate-400 tabular-nums">{s.mobile}</div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setProfileStudent(s)}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                          title="View profile"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(s)}
                              className="p-1.5 rounded-lg border border-slate-200 text-blue-600 hover:bg-blue-50"
                              title="Edit student"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(s)}
                              className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                              title="Delete student"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Student Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {editingId ? 'Edit Student Record' : 'Add New Student'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Student Name</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Roll Number</label>
                  <input
                    type="text"
                    required
                    value={form.rollNumber}
                    onChange={(e) => setForm((p) => ({ ...p, rollNumber: e.target.value }))}
                    placeholder="CE2026045"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number</label>
                  <input
                    type="tel"
                    required
                    minLength={7}
                    value={form.mobile}
                    onChange={(e) => setForm((p) => ({ ...p, mobile: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
                <select
                  value={form.department}
                  onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Academic Year</label>
                  <select
                    value={form.academicYear}
                    onChange={(e) => setForm((p) => ({ ...p, academicYear: e.target.value as AcademicYear }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {ACADEMIC_YEARS.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Class / Division</label>
                  <input
                    type="text"
                    required
                    maxLength={DIVISION_MAX_LENGTH}
                    value={form.division}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, division: formatDivisionInput(e.target.value) }))
                    }
                    placeholder="e.g. TB1"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm uppercase"
                  />
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                >
                  {saving ? 'Saving...' : 'Save Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Student Profile Modal */}
      {profileStudent && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between mb-4">
              <div>
                <p className="text-xs font-mono font-semibold text-blue-700">{profileStudent.rollNumber}</p>
                <h3 className="font-display text-xl font-bold text-slate-900">{profileStudent.name}</h3>
                <p className="text-xs text-slate-600">
                  {profileStudent.department} · {profileStudent.academicYear} (Div {profileStudent.division})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProfileStudent(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5 mb-5">
              <p><span className="text-slate-500">Email:</span> {profileStudent.email}</p>
              <p><span className="text-slate-500">Mobile:</span> {profileStudent.mobile}</p>
            </div>

            <h4 className="font-display text-sm font-bold text-slate-900 mb-2">
              Event Participation ({studentProfileActivity.regs.length} Registered · {studentProfileActivity.atts.filter((a) => a.status === 'present').length} Attended)
            </h4>
            {studentProfileActivity.regs.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No event registrations found for this student.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {studentProfileActivity.regs.map((r) => {
                  const att = studentProfileActivity.atts.find((a) => a.eventId === r.eventId);
                  return (
                    <div key={r.id} className="py-2.5 flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-slate-900">{r.eventTitle}</p>
                        <p className="text-slate-500 tabular-nums">{r.eventDate}</p>
                      </div>
                      <span className={`font-semibold ${att?.status === 'present' ? 'text-emerald-700' : 'text-slate-600'}`}>
                        {att ? att.status.toUpperCase() : r.status.toUpperCase()}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
