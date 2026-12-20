import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import Layout from '../components/Layout';
import StorageBar from '../components/StorageBar';
import { Loader2, Check } from 'lucide-react';

const SECTIONS = ['English', 'Russian', 'Chinese', 'Computer Science', 'Others'];

export default function Settings() {
  const { user, refreshUser } = useAuth();
  const [searchParams] = useSearchParams();
  const forcePassword = searchParams.get('changePassword') === '1';

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  // Username form
  const [newUsername, setNewUsername] = useState('');
  const [usernameMsg, setUsernameMsg] = useState('');
  const [usernameLoading, setUsernameLoading] = useState(false);

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMsg, setPasswordMsg] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);

  // Section
  const [section, setSection] = useState('');
  const [sectionMsg, setSectionMsg] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await api.get('/profile');
        setProfile(data);
        setNewUsername(data.user.username);
        setSection(data.user.section);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const handleUsername = async (e) => {
    e.preventDefault();
    setUsernameMsg('');
    setUsernameLoading(true);
    try {
      await api.put('/profile/username', { username: newUsername });
      setUsernameMsg('Username updated successfully');
      await refreshUser();
    } catch (err) {
      setUsernameMsg(err.response?.data?.error || 'Failed to update username');
    } finally {
      setUsernameLoading(false);
    }
  };

  const handlePassword = async (e) => {
    e.preventDefault();
    setPasswordMsg('');
    if (newPassword !== confirmPassword) {
      setPasswordMsg('New passwords do not match');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordMsg('Password must be at least 8 characters');
      return;
    }
    setPasswordLoading(true);
    try {
      await api.put('/profile/password', { currentPassword, newPassword });
      setPasswordMsg('Password updated successfully');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await refreshUser();
    } catch (err) {
      setPasswordMsg(err.response?.data?.error || 'Failed to update password');
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleSection = async (e) => {
    e.preventDefault();
    setSectionMsg('');
    try {
      await api.put('/profile/section', { section });
      setSectionMsg('Section updated');
      await refreshUser();
    } catch (err) {
      setSectionMsg(err.response?.data?.error || 'Failed to update section');
    }
  };

  if (loading) {
    return (
      <Layout title="Settings">
        <div className="flex items-center justify-center h-48">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600"></div>
        </div>
      </Layout>
    );
  }

  const storage = profile?.storage || { used: 0, max: 10 * 1024 * 1024 * 1024 };

  return (
    <Layout title="Settings">
      {forcePassword && (
        <div className="bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 text-sm rounded-xl px-4 py-3 mb-6">
          You must change your password before continuing.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Account info */}
        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-6">
          <h3 className="font-semibold text-[var(--text-primary)] mb-4">Account Information</h3>
          <div className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Username</span>
              <span className="font-medium text-[var(--text-primary)]">{profile?.user?.username}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Section</span>
              <span className="font-medium text-[var(--text-primary)] capitalize">{profile?.user?.section}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Role</span>
              <span className="font-medium text-[var(--text-primary)] capitalize">{profile?.user?.role}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Member since</span>
              <span className="font-medium text-[var(--text-primary)]">
                {profile?.user?.createdAt
                  ? new Date(profile.user.createdAt).toLocaleDateString()
                  : '—'}
              </span>
            </div>
          </div>

          <div className="mt-6">
            <h4 className="text-sm font-medium text-[var(--text-secondary)] mb-2">Storage</h4>
            <StorageBar used={storage.used} max={storage.max} />
          </div>
        </div>

        {/* Change username */}
        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-6">
          <h3 className="font-semibold text-[var(--text-primary)] mb-4">Change Username</h3>
          <form onSubmit={handleUsername} className="space-y-3">
            <input
              type="text"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {usernameMsg && (
              <p className={`text-sm ${usernameMsg.includes('success') ? 'text-green-600' : 'text-red-500'}`}>
                {usernameMsg}
              </p>
            )}
            <button
              type="submit"
              disabled={usernameLoading}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white px-4 py-2 rounded-xl text-sm font-medium"
            >
              {usernameLoading ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
              Save Username
            </button>
          </form>
        </div>

        {/* Change password */}
        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-6">
          <h3 className="font-semibold text-[var(--text-primary)] mb-4">Change Password</h3>
          <form onSubmit={handlePassword} className="space-y-3">
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              required
              className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password"
              required
              minLength={8}
              className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              required
              className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {passwordMsg && (
              <p className={`text-sm ${passwordMsg.includes('success') ? 'text-green-600' : 'text-red-500'}`}>
                {passwordMsg}
              </p>
            )}
            <button
              type="submit"
              disabled={passwordLoading}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white px-4 py-2 rounded-xl text-sm font-medium"
            >
              {passwordLoading ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
              Update Password
            </button>
          </form>
        </div>

        {/* Change section */}
        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-6">
          <h3 className="font-semibold text-[var(--text-primary)] mb-4">Change Section</h3>
          <form onSubmit={handleSection} className="space-y-3">
            <select
              value={section}
              onChange={(e) => setSection(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {SECTIONS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            {sectionMsg && (
              <p className={`text-sm ${sectionMsg.includes('updated') ? 'text-green-600' : 'text-red-500'}`}>
                {sectionMsg}
              </p>
            )}
            <button
              type="submit"
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-sm font-medium"
            >
              <Check size={16} />
              Save Section
            </button>
          </form>
        </div>
      </div>
    </Layout>
  );
}