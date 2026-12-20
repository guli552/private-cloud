import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import Layout from '../components/Layout';
import StorageBar from '../components/StorageBar';
import {
  ArrowLeft,
  HardDrive,
  File,
  Folder,
  Trash2,
  Loader2,
  Download,
  Key,
  UserX,
  UserCheck,
  Pencil,
  AlertTriangle,
  X,
  Check,
} from 'lucide-react';

const SECTIONS = ['English', 'Russian', 'Chinese', 'Computer Science', 'Others'];

function formatSize(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString();
}

export default function AdminUserProfile() {
  const { userId } = useParams();
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();

  const [tab, setTab] = useState('overview');
  const [data, setData] = useState(null);
  const [files, setFiles] = useState([]);
  const [folderTree, setFolderTree] = useState([]);
  const [recycleItems, setRecycleItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tabLoading, setTabLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(null);

  // Edit modals (admin only)
  const [editOpen, setEditOpen] = useState(false);
  const [editUsername, setEditUsername] = useState('');
  const [editSection, setEditSection] = useState('');
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');

  const isAdmin = currentUser?.role === 'ADMIN';

  const showMsg = (text, isError = false) => {
    if (isError) {
      setError(text);
      setMessage('');
    } else {
      setMessage(text);
      setError('');
    }
    setTimeout(() => {
      setMessage('');
      setError('');
    }, 3500);
  };

  const loadProfile = async () => {
    setLoading(true);
    setError('');
    try {
      // Teachers use teacher endpoint, admins use admin endpoint
      const endpoint =
        currentUser?.role === 'TEACHER'
          ? `/teacher/students/${userId}`
          : `/admin/users/${userId}`;

      const res = await api.get(endpoint);
      setData(res.data);
      setEditUsername(res.data?.user?.username || '');
      setEditSection(res.data?.user?.section || 'Others');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load user');
      setData(null);
    } finally {
      setLoading(false);
    }
  };

   const loadFiles = async () => {
    setTabLoading(true);
    try {
      const endpoint =
        currentUser?.role === 'TEACHER'
          ? `/teacher/students/${userId}/files`
          : `/admin/users/${userId}/files`;
      const res = await api.get(endpoint);
      setFiles(res.data?.files || []);
    } catch (err) {
      console.error(err);
      setFiles([]);
    } finally {
      setTabLoading(false);
    }
  };

  const loadFolders = async () => {
    setTabLoading(true);
    try {
      const endpoint =
        currentUser?.role === 'TEACHER'
          ? `/teacher/students/${userId}/folders`
          : `/admin/users/${userId}/folders`;
      const res = await api.get(endpoint);
      setFolderTree(res.data?.tree || []);
    } catch (err) {
      console.error(err);
      setFolderTree([]);
    } finally {
      setTabLoading(false);
    }
  };

  const loadRecycle = async () => {
    setTabLoading(true);
    try {
      const endpoint =
        currentUser?.role === 'TEACHER'
          ? `/teacher/students/${userId}/recycle`
          : `/admin/users/${userId}/recycle`;
      const res = await api.get(endpoint);
      setRecycleItems(res.data?.items || []);
    } catch (err) {
      console.error(err);
      setRecycleItems([]);
    } finally {
      setTabLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser) {
      loadProfile();
    }
  }, [userId, currentUser]);

  useEffect(() => {
    if (tab === 'files') loadFiles();
    if (tab === 'folders') loadFolders();
    if (tab === 'recycle') loadRecycle();
  }, [tab, userId]);

  // ===== Admin Actions =====
  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!isAdmin) return;
    setWorking('edit');
    try {
      await api.patch(`/admin/users/${userId}`, {
        username: editUsername,
        section: editSection,
      });
      showMsg('Profile updated');
      setEditOpen(false);
      await loadProfile();
    } catch (err) {
      showMsg(err.response?.data?.error || 'Update failed', true);
    } finally {
      setWorking(null);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (newPassword.length < 8) {
      showMsg('Password must be at least 8 characters', true);
      return;
    }
    setWorking('password');
    try {
      await api.put(`/admin/users/${userId}/password`, { newPassword });
      showMsg('Password reset successfully');
      setPasswordOpen(false);
      setNewPassword('');
    } catch (err) {
      showMsg(err.response?.data?.error || 'Password reset failed', true);
    } finally {
      setWorking(null);
    }
  };

  const handleToggleStatus = async () => {
    if (!isAdmin || !data?.user) return;
    setWorking('status');
    try {
      await api.patch(`/admin/users/${userId}`, {
        isActive: !data.user.isActive,
      });
      showMsg(data.user.isActive ? 'User deactivated' : 'User activated');
      await loadProfile();
    } catch (err) {
      showMsg(err.response?.data?.error || 'Failed', true);
    } finally {
      setWorking(null);
    }
  };

  const handleDeleteFile = async (fileId, name) => {
    if (!confirm(`Permanently delete "${name}"?`)) return;
    setWorking(fileId);
    try {
      await api.delete(`/admin/files/${fileId}`);
      showMsg('File deleted');
      await loadFiles();
      await loadProfile();
    } catch (err) {
      showMsg(err.response?.data?.error || 'Delete failed', true);
    } finally {
      setWorking(null);
    }
  };

  const handleDownload = (fileId) => {
    window.open(`/api/files/${fileId}/download`, '_blank');
  };

  const renderTree = (nodes, depth = 0) => {
    if (!nodes || nodes.length === 0) return null;
    return nodes.map((node) => (
      <div key={node.id}>
        <div
          className="flex items-center gap-2 py-1.5 px-2 rounded-lg hover:bg-[var(--bg-tertiary)]"
          style={{ paddingLeft: `${depth * 20 + 8}px` }}
        >
          <Folder size={16} className="text-amber-400 flex-shrink-0" fill="currentColor" />
          <span className="text-sm text-[var(--text-primary)]">{node.name}</span>
          <span className="text-xs text-[var(--text-secondary)] ml-auto">
            {node.created_at ? new Date(node.created_at).toLocaleDateString() : ''}
          </span>
        </div>
        {node.children && node.children.length > 0 && renderTree(node.children, depth + 1)}
      </div>
    ));
  };

  if (loading) {
    return (
      <Layout title="User Profile">
        <div className="flex items-center justify-center h-64">
          <Loader2 className="animate-spin text-blue-500" size={32} />
        </div>
      </Layout>
    );
  }

  if (!data || !data.user) {
    return (
      <Layout title="User Profile">
        <div className="text-center py-16">
          <p className="text-[var(--text-secondary)] mb-4">{error || 'User not found'}</p>
          <button
            onClick={() => navigate(isAdmin ? '/admin' : '/department-students')}
            className="text-blue-500 hover:underline"
          >
            Go Back
          </button>
        </div>
      </Layout>
    );
  }

  const profileUser = data.user || {};
  const storage = data.storage || {
    used: 0,
    remaining: 0,
    max: 10 * 1024 * 1024 * 1024,
    percentUsed: 0,
  };
  const counts = data.counts || {
    files: 0,
    folders: 0,
    trashFiles: 0,
    trashFolders: 0,
  };

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'files', label: 'Files' },
    { id: 'folders', label: 'Folders' },
    { id: 'recycle', label: 'Recycle Bin' },
  ];
  if (isAdmin) {
    tabs.push({ id: 'settings', label: 'Account Settings' });
  }

  return (
    <Layout title="User Profile">
      {message && (
        <div className="mb-4 bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300 text-sm rounded-xl px-4 py-3">
          {message}
        </div>
      )}
      {error && (
        <div className="mb-4 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm rounded-xl px-4 py-3">
          {error}
        </div>
      )}

      {/* Back button */}
      <button
        onClick={() => navigate(isAdmin ? '/admin' : '/department-students')}
        className="flex items-center gap-2 text-sm text-[var(--text-secondary)] hover:text-blue-500 mb-4"
      >
        <ArrowLeft size={16} />
        {isAdmin ? 'Back to Users' : 'Back to Department Students'}
      </button>

      {/* Profile Header */}
      <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-6 mb-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-blue-600 flex items-center justify-center text-white text-2xl font-bold">
              {(profileUser.username || '?').charAt(0).toUpperCase()}
            </div>
            <div>
              <h2 className="text-xl font-bold text-[var(--text-primary)]">
                {profileUser.username || 'Unknown'}
              </h2>
              <div className="flex flex-wrap items-center gap-2 mt-1 text-sm text-[var(--text-secondary)]">
                <span className="capitalize px-2 py-0.5 rounded-full bg-[var(--bg-tertiary)] text-xs font-medium">
                  {profileUser.role || 'user'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                    profileUser.isActive
                      ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                      : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                  }`}
                >
                  {profileUser.isActive ? 'Active' : 'Inactive'}
                </span>
                <span>{profileUser.departmentName || profileUser.section || '—'}</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                ID: {profileUser.id || '—'}
              </p>
            </div>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setEditOpen(true)}
                className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm bg-[var(--bg-tertiary)] hover:bg-blue-600 hover:text-white transition-colors"
              >
                <Pencil size={14} /> Edit Profile
              </button>
              <button
                onClick={() => setPasswordOpen(true)}
                className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm bg-[var(--bg-tertiary)] hover:bg-blue-600 hover:text-white transition-colors"
              >
                <Key size={14} /> Reset Password
              </button>
              {profileUser.role !== 'ADMIN' && (
                <button
                  onClick={handleToggleStatus}
                  disabled={working === 'status'}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm transition-colors ${
                    profileUser.isActive
                      ? 'bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-900/20'
                      : 'bg-green-50 text-green-600 hover:bg-green-100 dark:bg-green-900/20'
                  }`}
                >
                  {profileUser.isActive ? <UserX size={14} /> : <UserCheck size={14} />}
                  {profileUser.isActive ? 'Deactivate' : 'Activate'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 overflow-x-auto border-b border-[var(--border)]">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
              tab === t.id
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-5">
              <div className="flex items-center gap-3 mb-2">
                <HardDrive size={18} className="text-violet-500" />
                <span className="text-sm text-[var(--text-secondary)]">Storage Used</span>
              </div>
              <p className="text-xl font-bold text-[var(--text-primary)]">{formatSize(storage.used)}</p>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                of 10 GB ({storage.percentUsed || 0}%)
              </p>
            </div>
            <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-5">
              <div className="flex items-center gap-3 mb-2">
                <HardDrive size={18} className="text-blue-500" />
                <span className="text-sm text-[var(--text-secondary)]">Remaining</span>
              </div>
              <p className="text-xl font-bold text-[var(--text-primary)]">{formatSize(storage.remaining)}</p>
            </div>
            <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-5">
              <div className="flex items-center gap-3 mb-2">
                <File size={18} className="text-emerald-500" />
                <span className="text-sm text-[var(--text-secondary)]">Files</span>
              </div>
              <p className="text-xl font-bold text-[var(--text-primary)]">{counts.files || 0}</p>
            </div>
            <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-5">
              <div className="flex items-center gap-3 mb-2">
                <Folder size={18} className="text-amber-500" />
                <span className="text-sm text-[var(--text-secondary)]">Folders</span>
              </div>
              <p className="text-xl font-bold text-[var(--text-primary)]">{counts.folders || 0}</p>
            </div>
          </div>

          <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-6">
            <h3 className="font-semibold text-[var(--text-primary)] mb-3">Storage Usage</h3>
            <StorageBar used={storage.used || 0} max={storage.max || 10737418240} />
          </div>

          <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-6">
            <h3 className="font-semibold text-[var(--text-primary)] mb-4">Account Information</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Username</span>
                <span className="font-medium text-[var(--text-primary)]">{profileUser.username}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Role</span>
                <span className="font-medium text-[var(--text-primary)] capitalize">{profileUser.role}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Department</span>
                <span className="font-medium text-[var(--text-primary)]">
                  {profileUser.departmentName || '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Status</span>
                <span className={`font-medium ${profileUser.isActive ? 'text-green-500' : 'text-red-500'}`}>
                  {profileUser.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Registered</span>
                <span className="font-medium text-[var(--text-primary)]">{formatDate(profileUser.createdAt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Last Updated</span>
                <span className="font-medium text-[var(--text-primary)]">{formatDate(profileUser.updatedAt)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FILES */}
      {tab === 'files' && (
        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl overflow-hidden">
          {tabLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="animate-spin text-blue-500" size={28} />
            </div>
          ) : files.length === 0 ? (
            <div className="text-center py-12 text-[var(--text-secondary)]">No files uploaded</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--text-secondary)]">
                  <th className="text-left px-4 py-3 font-medium">File Name</th>
                  <th className="text-left px-4 py-3 font-medium">Size</th>
                  <th className="text-left px-4 py-3 font-medium hidden md:table-cell">Uploaded</th>
                  <th className="text-right px-4 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {files.map((f) => (
                  <tr key={f.id} className="border-b border-[var(--border)] hover:bg-[var(--bg-tertiary)]">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <File size={16} className="text-blue-400" />
                        <span className="font-medium text-[var(--text-primary)] truncate max-w-[220px]">
                          {f.original_name}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">{formatSize(f.size)}</td>
                    <td className="px-4 py-3 text-[var(--text-secondary)] hidden md:table-cell">
                      {f.created_at ? new Date(f.created_at).toLocaleDateString() : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => handleDownload(f.id)}
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-primary)] text-[var(--text-secondary)]"
                        >
                          <Download size={15} />
                        </button>
                        {isAdmin && (
                          <button
                            onClick={() => handleDeleteFile(f.id, f.original_name)}
                            disabled={working === f.id}
                            className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-red-500"
                          >
                            {working === f.id ? (
                              <Loader2 size={15} className="animate-spin" />
                            ) : (
                              <Trash2 size={15} />
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* FOLDERS */}
      {tab === 'folders' && (
        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-4">
          {tabLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="animate-spin text-blue-500" size={28} />
            </div>
          ) : folderTree.length === 0 ? (
            <div className="text-center py-12 text-[var(--text-secondary)]">No folders created</div>
          ) : (
            <div className="space-y-0.5">{renderTree(folderTree)}</div>
          )}
        </div>
      )}

      {/* RECYCLE */}
      {tab === 'recycle' && (
        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl overflow-hidden">
          {tabLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="animate-spin text-blue-500" size={28} />
            </div>
          ) : recycleItems.length === 0 ? (
            <div className="text-center py-12 text-[var(--text-secondary)]">Recycle Bin is empty</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--text-secondary)]">
                  <th className="text-left px-4 py-3 font-medium">Name</th>
                  <th className="text-left px-4 py-3 font-medium">Type</th>
                  <th className="text-left px-4 py-3 font-medium">Days Left</th>
                </tr>
              </thead>
              <tbody>
                {recycleItems.map((item) => (
                  <tr key={item.id} className="border-b border-[var(--border)]">
                    <td className="px-4 py-3 font-medium text-[var(--text-primary)]">{item.name}</td>
                    <td className="px-4 py-3 text-[var(--text-secondary)] capitalize">{item.type}</td>
                    <td className="px-4 py-3">
                      <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                        {item.daysRemaining} days
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* SETTINGS (admin only) */}
      {tab === 'settings' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-6">
            <h3 className="font-semibold text-[var(--text-primary)] mb-4">Edit User Information</h3>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-sm text-[var(--text-secondary)] mb-1">Username</label>
                <input
                  type="text"
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm text-[var(--text-secondary)] mb-1">Section</label>
                <select
                  value={editSection}
                  onChange={(e) => setEditSection(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {SECTIONS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={working === 'edit'}
                className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white px-4 py-2 rounded-xl text-sm font-medium"
              >
                {working === 'edit' ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
                Save Changes
              </button>
            </form>
          </div>

          <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-6">
            <h3 className="font-semibold text-[var(--text-primary)] mb-4">Reset Password</h3>
            <form onSubmit={handleResetPassword} className="space-y-4">
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 8 chars)"
                minLength={8}
                required
                className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={working === 'password'}
                className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white px-4 py-2 rounded-xl text-sm font-medium"
              >
                {working === 'password' ? <Loader2 size={16} className="animate-spin" /> : <Key size={16} />}
                Reset Password
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editOpen && isAdmin && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <form onSubmit={handleSaveProfile} className="bg-[var(--bg-secondary)] rounded-2xl p-6 w-full max-w-sm border border-[var(--border)] shadow-xl">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-semibold text-[var(--text-primary)]">Edit Profile</h3>
              <button type="button" onClick={() => setEditOpen(false)}>
                <X size={18} className="text-[var(--text-secondary)]" />
              </button>
            </div>
            <input
              type="text"
              value={editUsername}
              onChange={(e) => setEditUsername(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500 mb-3"
            />
            <select
              value={editSection}
              onChange={(e) => setEditSection(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500 mb-4"
            >
              {SECTIONS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setEditOpen(false)} className="px-4 py-2 rounded-xl text-sm text-[var(--text-secondary)]">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl text-sm bg-blue-600 text-white">
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Password Modal */}
      {passwordOpen && isAdmin && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <form onSubmit={handleResetPassword} className="bg-[var(--bg-secondary)] rounded-2xl p-6 w-full max-w-sm border border-[var(--border)] shadow-xl">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-semibold text-[var(--text-primary)]">Reset Password</h3>
              <button type="button" onClick={() => setPasswordOpen(false)}>
                <X size={18} className="text-[var(--text-secondary)]" />
              </button>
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
              <button type="button" onClick={() => setPasswordOpen(false)} className="px-4 py-2 rounded-xl text-sm text-[var(--text-secondary)]">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl text-sm bg-blue-600 text-white">
                Reset
              </button>
            </div>
          </form>
        </div>
      )}
    </Layout>
  );
}