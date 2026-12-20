import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/client';
import Layout from '../components/Layout';
import StorageBar from '../components/StorageBar';
import {
  Users,
  HardDrive,
  File,
  Folder,
  Loader2,
  MoreVertical,
  Key,
  UserX,
  UserCheck,
  Trash2,
  Download,
  Search,
  X,
  Building2,
  Plus,
  Pencil,
  Check,
} from 'lucide-react';

function formatSize(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

export default function Admin() {
  const navigate = useNavigate();

  const [tab, setTab] = useState('users'); // users | files | departments
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [files, setFiles] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sort, setSort] = useState('created_at');
  const [order, setOrder] = useState('desc');
  const [menuOpen, setMenuOpen] = useState(null);
  const [working, setWorking] = useState(null);
  const [message, setMessage] = useState('');

  // Modals
  const [passwordModal, setPasswordModal] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [roleModal, setRoleModal] = useState(null);
  const [selectedRole, setSelectedRole] = useState('');
  const [deptModal, setDeptModal] = useState(null);
  const [selectedDeptId, setSelectedDeptId] = useState('');
  const [newDeptName, setNewDeptName] = useState('');
  const [editingDept, setEditingDept] = useState(null);
  const [editDeptName, setEditDeptName] = useState('');

  const showMsg = (text) => {
    setMessage(text);
    setTimeout(() => setMessage(''), 3500);
  };

  const loadUsers = async () => {
    try {
      const params = { sort, order };
      if (search) params.search = search;
      if (roleFilter) params.role = roleFilter;
      if (departmentFilter) params.departmentId = departmentFilter;
      if (statusFilter) params.status = statusFilter;

      const res = await api.get('/admin/users', { params });
      setUsers(res.data.users || []);
    } catch (err) {
      console.error(err);
    }
  };

  const loadFiles = async () => {
    try {
      const res = await api.get('/admin/files', {
        params: search ? { search } : {},
      });
      setFiles(res.data.files || []);
    } catch (err) {
      console.error(err);
    }
  };

  const loadDepartments = async () => {
    try {
      const res = await api.get('/admin/departments');
      setDepartments(res.data.departments || []);
    } catch (err) {
      console.error(err);
    }
  };

  const loadStats = async () => {
    try {
      const res = await api.get('/admin/stats');
      setStats(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  const load = async () => {
    setLoading(true);
    await Promise.all([loadStats(), loadUsers(), loadFiles(), loadDepartments()]);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      if (tab === 'users') loadUsers();
      else if (tab === 'files') loadFiles();
      else if (tab === 'departments') loadDepartments();
    }, 300);
    return () => clearTimeout(t);
  }, [search, roleFilter, departmentFilter, statusFilter, sort, order, tab]);

  // ===== User Actions =====
  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 8) {
      showMsg('Password must be at least 8 characters');
      return;
    }
    setWorking(passwordModal.id);
    try {
      await api.put(`/admin/users/${passwordModal.id}/password`, { newPassword });
      showMsg(`Password reset for ${passwordModal.username}`);
      setPasswordModal(null);
      setNewPassword('');
    } catch (err) {
      showMsg(err.response?.data?.error || 'Failed to reset password');
    } finally {
      setWorking(null);
    }
  };

  const handleToggleStatus = async (user) => {
    if (user.role === 'ADMIN') {
      showMsg('Cannot deactivate admin');
      return;
    }
    setWorking(user.id);
    try {
      await api.patch(`/admin/users/${user.id}`, { isActive: !user.is_active });
      showMsg(user.is_active ? `${user.username} deactivated` : `${user.username} activated`);
      await loadUsers();
    } catch (err) {
      showMsg(err.response?.data?.error || 'Failed');
    } finally {
      setWorking(null);
      setMenuOpen(null);
    }
  };

  const handleDeleteUser = async (user) => {
    if (user.role === 'ADMIN') {
      showMsg('Cannot delete admin');
      return;
    }
    if (!confirm(`Delete "${user.username}" and ALL their files permanently?`)) return;
    setWorking(user.id);
    try {
      await api.delete(`/admin/users/${user.id}`);
      showMsg(`User ${user.username} deleted`);
      await load();
    } catch (err) {
      showMsg(err.response?.data?.error || 'Failed to delete user');
    } finally {
      setWorking(null);
      setMenuOpen(null);
    }
  };

  const handleChangeRole = async (e) => {
    e.preventDefault();
    setWorking(roleModal.id);
    try {
      await api.patch(`/admin/users/${roleModal.id}`, { role: selectedRole });
      showMsg(`Role updated to ${selectedRole}`);
      setRoleModal(null);
      await loadUsers();
    } catch (err) {
      showMsg(err.response?.data?.error || 'Failed to change role');
    } finally {
      setWorking(null);
    }
  };

  const handleChangeDepartment = async (e) => {
    e.preventDefault();
    setWorking(deptModal.id);
    try {
      await api.patch(`/admin/users/${deptModal.id}`, {
        departmentId: selectedDeptId || null,
      });
      showMsg('Department updated');
      setDeptModal(null);
      await loadUsers();
    } catch (err) {
      showMsg(err.response?.data?.error || 'Failed to change department');
    } finally {
      setWorking(null);
    }
  };

  // ===== Department Actions =====
  const handleCreateDepartment = async (e) => {
    e.preventDefault();
    if (!newDeptName.trim()) return;
    try {
      await api.post('/admin/departments', { name: newDeptName.trim() });
      showMsg('Department created');
      setNewDeptName('');
      await loadDepartments();
    } catch (err) {
      showMsg(err.response?.data?.error || 'Failed to create department');
    }
  };

  const handleRenameDepartment = async (e) => {
    e.preventDefault();
    if (!editDeptName.trim()) return;
    try {
      await api.patch(`/admin/departments/${editingDept.id}`, { name: editDeptName.trim() });
      showMsg('Department renamed');
      setEditingDept(null);
      await loadDepartments();
    } catch (err) {
      showMsg(err.response?.data?.error || 'Failed to rename');
    }
  };

  const handleDeleteDepartment = async (dept) => {
    if (!confirm(`Delete department "${dept.name}"?`)) return;
    try {
      await api.delete(`/admin/departments/${dept.id}`);
      showMsg('Department deleted');
      await loadDepartments();
    } catch (err) {
      showMsg(err.response?.data?.error || 'Cannot delete department (users still assigned)');
    }
  };

  // ===== File Actions =====
  const handleDownload = (fileId) => {
    window.open(`/api/files/${fileId}/download`, '_blank');
  };

  const handleDeleteFile = async (file) => {
    if (!confirm(`Permanently delete "${file.original_name}"?`)) return;
    setWorking(file.id);
    try {
      await api.delete(`/admin/files/${file.id}`);
      showMsg('File deleted');
      await loadFiles();
      await loadStats();
    } catch (err) {
      showMsg(err.response?.data?.error || 'Failed to delete file');
    } finally {
      setWorking(null);
    }
  };

  const totals = stats?.totals || {};

  return (
    <Layout title="Admin Panel — God Mode">
      {message && (
        <div className="mb-4 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 text-sm rounded-xl px-4 py-3">
          {message}
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-5">
          <div className="flex items-center gap-3 mb-2">
            <Users size={20} className="text-blue-500" />
            <span className="text-sm text-[var(--text-secondary)]">Users</span>
          </div>
          <p className="text-2xl font-bold text-[var(--text-primary)]">
            {totals.users ?? users.filter((u) => u.role !== 'ADMIN').length}
          </p>
        </div>
        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-5">
          <div className="flex items-center gap-3 mb-2">
            <HardDrive size={20} className="text-violet-500" />
            <span className="text-sm text-[var(--text-secondary)]">Storage Used</span>
          </div>
          <p className="text-2xl font-bold text-[var(--text-primary)]">
            {formatSize(totals.storageUsed)}
          </p>
        </div>
        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-5">
          <div className="flex items-center gap-3 mb-2">
            <File size={20} className="text-emerald-500" />
            <span className="text-sm text-[var(--text-secondary)]">Total Files</span>
          </div>
          <p className="text-2xl font-bold text-[var(--text-primary)]">{totals.files || 0}</p>
        </div>
        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-5">
          <div className="flex items-center gap-3 mb-2">
            <Building2 size={20} className="text-amber-500" />
            <span className="text-sm text-[var(--text-secondary)]">Departments</span>
          </div>
          <p className="text-2xl font-bold text-[var(--text-primary)]">{departments.length}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-4 flex-wrap">
        {['users', 'files', 'departments'].map((t) => (
          <button
            key={t}
            onClick={() => {
              setTab(t);
              setSearch('');
            }}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors capitalize ${
              tab === t
                ? 'bg-blue-600 text-white'
                : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] border border-[var(--border)]'
            }`}
          >
            {t === 'departments' ? 'Departments' : t === 'files' ? 'All Files' : 'Users'}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 border-b border-[var(--border)] flex flex-wrap items-center gap-3">
          <h3 className="font-semibold text-[var(--text-primary)] mr-auto capitalize">
            {tab === 'departments' ? 'Departments' : tab === 'files' ? 'All Files' : 'All Users'}
          </h3>

          {tab !== 'departments' && (
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === 'users' ? 'Search users...' : 'Search files...'}
                className="pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500 w-44"
              />
            </div>
          )}

          {tab === 'users' && (
            <>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] text-sm text-[var(--text-primary)]"
              >
                <option value="">All Roles</option>
                <option value="ADMIN">Admin</option>
                <option value="TEACHER">Teacher</option>
                <option value="STUDENT">Student</option>
              </select>

              <select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] text-sm text-[var(--text-primary)]"
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] text-sm text-[var(--text-primary)]"
              >
                <option value="">All Status</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </>
          )}
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="animate-spin text-blue-500" size={28} />
          </div>
        ) : tab === 'users' ? (
          /* ===== USERS TABLE ===== */
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-[var(--text-secondary)]">
                <th className="text-left px-4 py-3 font-medium">Username</th>
                <th className="text-left px-4 py-3 font-medium hidden sm:table-cell">Role</th>
                <th className="text-left px-4 py-3 font-medium hidden md:table-cell">Department</th>
                <th className="text-left px-4 py-3 font-medium">Storage</th>
                <th className="text-left px-4 py-3 font-medium hidden lg:table-cell">Files</th>
                <th className="text-left px-4 py-3 font-medium hidden md:table-cell">Status</th>
                <th className="text-right px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-[var(--text-secondary)]">No users found</td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr
                    key={u.id}
                    className="border-b border-[var(--border)] hover:bg-[var(--bg-tertiary)] cursor-pointer"
                    onClick={() => navigate(`/admin/users/${u.id}`)}
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-[var(--text-primary)] hover:text-blue-500">{u.username}</div>
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell">
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                        u.role === 'ADMIN' ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300' :
                        u.role === 'TEACHER' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' :
                        'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
                      }`}>
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[var(--text-secondary)] hidden md:table-cell">
                      {u.departmentName || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="w-28">
                        <StorageBar used={Number(u.storageUsed) || 0} max={10 * 1024 * 1024 * 1024} showLabel={false} />
                        <p className="text-xs text-[var(--text-secondary)] mt-1">{formatSize(u.storageUsed)}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[var(--text-secondary)] hidden lg:table-cell">{u.fileCount || 0}</td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                        u.is_active
                          ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                          : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                      }`}>
                        {u.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right relative">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuOpen(menuOpen === u.id ? null : u.id);
                        }}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-primary)]"
                      >
                        <MoreVertical size={16} className="text-[var(--text-secondary)]" />
                      </button>

                      {menuOpen === u.id && (
                        <div
                          className="absolute right-4 top-10 z-30 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl shadow-lg py-1 w-52 text-left"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            onClick={() => {
                              setPasswordModal(u);
                              setNewPassword('');
                              setMenuOpen(null);
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
                          >
                            <Key size={14} /> Reset Password
                          </button>
                          <button
                            onClick={() => {
                              setRoleModal(u);
                              setSelectedRole(u.role);
                              setMenuOpen(null);
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
                          >
                            <Users size={14} /> Change Role
                          </button>
                          <button
                            onClick={() => {
                              setDeptModal(u);
                              setSelectedDeptId(u.departmentId || '');
                              setMenuOpen(null);
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
                          >
                            <Building2 size={14} /> Change Department
                          </button>
                          <button
                            onClick={() => handleToggleStatus(u)}
                            disabled={u.role === 'ADMIN'}
                            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] disabled:opacity-50"
                          >
                            {u.is_active ? <><UserX size={14} /> Deactivate</> : <><UserCheck size={14} /> Activate</>}
                          </button>
                          <button
                            onClick={() => handleDeleteUser(u)}
                            disabled={u.role === 'ADMIN'}
                            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                          >
                            <Trash2 size={14} /> Delete User
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : tab === 'files' ? (
          /* ===== FILES TABLE ===== */
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-[var(--text-secondary)]">
                <th className="text-left px-4 py-3 font-medium">File Name</th>
                <th className="text-left px-4 py-3 font-medium hidden sm:table-cell">Owner</th>
                <th className="text-left px-4 py-3 font-medium">Size</th>
                <th className="text-left px-4 py-3 font-medium hidden md:table-cell">Uploaded</th>
                <th className="text-right px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {files.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-10 text-[var(--text-secondary)]">No files found</td>
                </tr>
              ) : (
                files.map((f) => (
                  <tr key={f.id} className="border-b border-[var(--border)] hover:bg-[var(--bg-tertiary)]">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <File size={16} className="text-blue-400" />
                        <span className="font-medium text-[var(--text-primary)] truncate max-w-[200px]">
                          {f.original_name}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[var(--text-secondary)] hidden sm:table-cell">
                      {f.owner_username}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">{formatSize(f.size)}</td>
                    <td className="px-4 py-3 text-[var(--text-secondary)] hidden md:table-cell">
                      {f.created_at ? new Date(f.created_at).toLocaleDateString() : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button onClick={() => handleDownload(f.id)} className="p-1.5 rounded-lg hover:bg-[var(--bg-primary)] text-[var(--text-secondary)]">
                          <Download size={16} />
                        </button>
                        <button
                          onClick={() => handleDeleteFile(f)}
                          disabled={working === f.id}
                          className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-red-500"
                        >
                          {working === f.id ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : (
          /* ===== DEPARTMENTS TAB ===== */
          <div className="p-4">
            {/* Create form */}
            <form onSubmit={handleCreateDepartment} className="flex gap-2 mb-6">
              <input
                type="text"
                value={newDeptName}
                onChange={(e) => setNewDeptName(e.target.value)}
                placeholder="New department name"
                className="flex-1 px-4 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-sm font-medium"
              >
                <Plus size={16} /> Create
              </button>
            </form>

            <div className="space-y-2">
              {departments.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between p-4 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)]"
                >
                  {editingDept?.id === d.id ? (
                    <form onSubmit={handleRenameDepartment} className="flex gap-2 flex-1">
                      <input
                        type="text"
                        value={editDeptName}
                        onChange={(e) => setEditDeptName(e.target.value)}
                        autoFocus
                        className="flex-1 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)]"
                      />
                      <button type="submit" className="p-1.5 text-green-500"><Check size={18} /></button>
                      <button type="button" onClick={() => setEditingDept(null)} className="p-1.5 text-[var(--text-secondary)]"><X size={18} /></button>
                    </form>
                  ) : (
                    <>
                      <div>
                        <div className="font-medium text-[var(--text-primary)]">{d.name}</div>
                        <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                          {d.teacherCount} teachers · {d.studentCount} students
                        </div>
                      </div>
                      <div className="flex gap-1">
                        <button
                          onClick={() => {
                            setEditingDept(d);
                            setEditDeptName(d.name);
                          }}
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-tertiary)] text-[var(--text-secondary)]"
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          onClick={() => handleDeleteDepartment(d)}
                          className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-red-500"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Password Modal */}
      {passwordModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <form onSubmit={handleResetPassword} className="bg-[var(--bg-secondary)] rounded-2xl p-6 w-full max-w-sm border border-[var(--border)] shadow-xl">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-semibold text-[var(--text-primary)]">Reset Password — {passwordModal.username}</h3>
              <button type="button" onClick={() => setPasswordModal(null)}><X size={18} className="text-[var(--text-secondary)]" /></button>
            </div>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 8 chars)"
              required
              minLength={8}
              autoFocus
              className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500 mb-4"
            />
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setPasswordModal(null)} className="px-4 py-2 rounded-xl text-sm text-[var(--text-secondary)]">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl text-sm bg-blue-600 text-white">Reset</button>
            </div>
          </form>
        </div>
      )}

      {/* Role Modal */}
      {roleModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <form onSubmit={handleChangeRole} className="bg-[var(--bg-secondary)] rounded-2xl p-6 w-full max-w-sm border border-[var(--border)] shadow-xl">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-semibold text-[var(--text-primary)]">Change Role — {roleModal.username}</h3>
              <button type="button" onClick={() => setRoleModal(null)}><X size={18} className="text-[var(--text-secondary)]" /></button>
            </div>
            <select
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500 mb-4"
            >
              <option value="STUDENT">Student</option>
              <option value="TEACHER">Teacher</option>
              <option value="ADMIN">Admin</option>
            </select>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setRoleModal(null)} className="px-4 py-2 rounded-xl text-sm text-[var(--text-secondary)]">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl text-sm bg-blue-600 text-white">Save</button>
            </div>
          </form>
        </div>
      )}

      {/* Department Modal */}
      {deptModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <form onSubmit={handleChangeDepartment} className="bg-[var(--bg-secondary)] rounded-2xl p-6 w-full max-w-sm border border-[var(--border)] shadow-xl">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-semibold text-[var(--text-primary)]">Change Department — {deptModal.username}</h3>
              <button type="button" onClick={() => setDeptModal(null)}><X size={18} className="text-[var(--text-secondary)]" /></button>
            </div>
            <select
              value={selectedDeptId}
              onChange={(e) => setSelectedDeptId(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500 mb-4"
            >
              <option value="">No Department</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setDeptModal(null)} className="px-4 py-2 rounded-xl text-sm text-[var(--text-secondary)]">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl text-sm bg-blue-600 text-white">Save</button>
            </div>
          </form>
        </div>
      )}
    </Layout>
  );
}