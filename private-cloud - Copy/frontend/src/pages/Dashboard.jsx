import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';
import Layout from '../components/Layout';
import StorageBar from '../components/StorageBar';
import {
  FolderOpen,
  File,
  HardDrive,
  Upload,
  Trash2,
  ArrowRight,
} from 'lucide-react';

export default function Dashboard() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await api.get('/profile');
        setProfile(data);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (loading) {
    return (
      <Layout title="Dashboard">
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600"></div>
        </div>
      </Layout>
    );
  }

  const storage = profile?.storage || { used: 0, max: 10 * 1024 * 1024 * 1024 };
  const counts = profile?.counts || { files: 0, folders: 0 };

  return (
    <Layout title="Dashboard">
      {/* Welcome */}
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-[var(--text-primary)]">
          Welcome back, {user?.username}!
        </h2>
        <p className="text-[var(--text-secondary)] mt-1">
          Section: <span className="capitalize font-medium">{user?.section}</span>
        </p>
      </div>

      {/* Stats cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-5">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center text-blue-600">
              <File size={20} />
            </div>
            <span className="text-sm text-[var(--text-secondary)]">Total Files</span>
          </div>
          <p className="text-2xl font-bold text-[var(--text-primary)]">{counts.files}</p>
        </div>

        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-5">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center text-emerald-600">
              <FolderOpen size={20} />
            </div>
            <span className="text-sm text-[var(--text-secondary)]">Total Folders</span>
          </div>
          <p className="text-2xl font-bold text-[var(--text-primary)]">{counts.folders}</p>
        </div>

        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-5">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-900/30 flex items-center justify-center text-violet-600">
              <HardDrive size={20} />
            </div>
            <span className="text-sm text-[var(--text-secondary)]">Storage Used</span>
          </div>
          <p className="text-2xl font-bold text-[var(--text-primary)]">
            {(storage.used / (1024 * 1024 * 1024)).toFixed(2)} GB
          </p>
        </div>

        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-5">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center text-amber-600">
              <HardDrive size={20} />
            </div>
            <span className="text-sm text-[var(--text-secondary)]">Remaining</span>
          </div>
          <p className="text-2xl font-bold text-[var(--text-primary)]">
            {(storage.remaining / (1024 * 1024 * 1024)).toFixed(2)} GB
          </p>
        </div>
      </div>

      {/* Storage progress */}
      <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-6 mb-8">
        <h3 className="font-semibold text-[var(--text-primary)] mb-4">Storage Usage</h3>
        <StorageBar used={storage.used} max={storage.max} />
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Link
          to="/files"
          className="flex items-center gap-4 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-5 hover:border-blue-500 transition-colors group"
        >
          <div className="w-12 h-12 rounded-xl bg-blue-600 flex items-center justify-center text-white">
            <Upload size={22} />
          </div>
          <div className="flex-1">
            <h4 className="font-semibold text-[var(--text-primary)]">Upload Files</h4>
            <p className="text-sm text-[var(--text-secondary)]">Add files to your storage</p>
          </div>
          <ArrowRight size={18} className="text-[var(--text-secondary)] group-hover:text-blue-500" />
        </Link>

        <Link
          to="/files"
          className="flex items-center gap-4 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-5 hover:border-blue-500 transition-colors group"
        >
          <div className="w-12 h-12 rounded-xl bg-emerald-600 flex items-center justify-center text-white">
            <FolderOpen size={22} />
          </div>
          <div className="flex-1">
            <h4 className="font-semibold text-[var(--text-primary)]">My Files</h4>
            <p className="text-sm text-[var(--text-secondary)]">Browse your folders</p>
          </div>
          <ArrowRight size={18} className="text-[var(--text-secondary)] group-hover:text-blue-500" />
        </Link>

        <Link
          to="/recycle"
          className="flex items-center gap-4 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-5 hover:border-blue-500 transition-colors group"
        >
          <div className="w-12 h-12 rounded-xl bg-red-500 flex items-center justify-center text-white">
            <Trash2 size={22} />
          </div>
          <div className="flex-1">
            <h4 className="font-semibold text-[var(--text-primary)]">Recycle Bin</h4>
            <p className="text-sm text-[var(--text-secondary)]">Restore or delete items</p>
          </div>
          <ArrowRight size={18} className="text-[var(--text-secondary)] group-hover:text-blue-500" />
        </Link>
      </div>
    </Layout>
  );
}