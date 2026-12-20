import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import Layout from '../components/Layout';
import StorageBar from '../components/StorageBar';
import { Users, Loader2, Search, FolderOpen, File } from 'lucide-react';

function formatSize(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

export default function DepartmentStudents() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [students, setStudents] = useState([]);
  const [departmentName, setDepartmentName] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const { data } = await api.get('/teacher/students');
        setStudents(data.students || []);
        setDepartmentName(data.departmentName || user?.departmentName || 'Your Department');
      } catch (err) {
        setError(err.response?.data?.error || 'Failed to load students');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const filtered = students.filter((s) =>
    s.username.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <Layout title="Department Students">
      <div className="mb-6">
        <h2 className="text-xl font-bold text-[var(--text-primary)]">
          Students in {departmentName}
        </h2>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          You can view and manage files of students in your department.
        </p>
      </div>

      {error && (
        <div className="mb-4 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm rounded-xl px-4 py-3">
          {error}
        </div>
      )}

      {/* Search */}
      <div className="relative mb-4 max-w-xs">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search students..."
          className="w-full pl-9 pr-4 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="animate-spin text-blue-500" size={32} />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16">
          <Users size={48} className="mx-auto text-[var(--text-secondary)] mb-4 opacity-40" />
          <p className="text-[var(--text-secondary)]">
            {search ? 'No students match your search' : 'No students in this department yet'}
          </p>
        </div>
      ) : (
        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-[var(--text-secondary)]">
                <th className="text-left px-4 py-3 font-medium">Username</th>
                <th className="text-left px-4 py-3 font-medium hidden sm:table-cell">Storage</th>
                <th className="text-left px-4 py-3 font-medium hidden md:table-cell">Files</th>
                <th className="text-left px-4 py-3 font-medium hidden md:table-cell">Folders</th>
                <th className="text-left px-4 py-3 font-medium hidden lg:table-cell">Status</th>
                <th className="text-right px-4 py-3 font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => (
                <tr
                  key={s.id}
                  className="border-b border-[var(--border)] hover:bg-[var(--bg-tertiary)] cursor-pointer"
                  onClick={() => navigate(`/admin/users/${s.id}`)}
                >
                  <td className="px-4 py-3">
                    <div className="font-medium text-[var(--text-primary)]">{s.username}</div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      Joined {s.createdAt ? new Date(s.createdAt).toLocaleDateString() : '—'}
                    </div>
                  </td>
                  <td className="px-4 py-3 hidden sm:table-cell">
                    <div className="w-28">
                      <StorageBar
                        used={s.storageUsed || 0}
                        max={10 * 1024 * 1024 * 1024}
                        showLabel={false}
                      />
                      <p className="text-xs text-[var(--text-secondary)] mt-1">
                        {formatSize(s.storageUsed)}
                      </p>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[var(--text-secondary)] hidden md:table-cell">
                    <div className="flex items-center gap-1">
                      <File size={14} /> {s.fileCount}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[var(--text-secondary)] hidden md:table-cell">
                    <div className="flex items-center gap-1">
                      <FolderOpen size={14} /> {s.folderCount}
                    </div>
                  </td>
                  <td className="px-4 py-3 hidden lg:table-cell">
                    <span
                      className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                        s.isActive
                          ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                          : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                      }`}
                    >
                      {s.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/admin/users/${s.id}`);
                      }}
                      className="text-sm text-blue-500 hover:underline"
                    >
                      Open Profile
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Layout>
  );
}