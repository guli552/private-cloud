import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  Cloud,
  LayoutDashboard,
  FolderOpen,
  Trash2,
  Settings,
  LogOut,
  Shield,
  Moon,
  Sun,
  HardDrive,
  Users,
  Share2,
  Building2,
} from 'lucide-react';

export default function Sidebar() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const role = user?.role;

  // Common items for everyone
  const commonItems = [
    { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/files', icon: FolderOpen, label: 'My Files' },
  ];

  // Role-specific items
  const teacherItems = [
    { to: '/department-students', icon: Users, label: 'Department Students' },
    { to: '/shared-with-me', icon: Share2, label: 'Shared with Me' },
  ];

  const studentItems = [
    { to: '/shared-with-me', icon: Share2, label: 'Shared with Me' },
  ];

  const adminItems = [
    { to: '/admin', icon: Shield, label: 'Admin Panel' },
  ];

  let roleItems = [];
  if (role === 'TEACHER') roleItems = teacherItems;
  if (role === 'STUDENT') roleItems = studentItems;
  if (role === 'ADMIN') roleItems = adminItems;

  const bottomItems = [
    { to: '/recycle', icon: Trash2, label: 'Recycle Bin' },
    { to: '/settings', icon: Settings, label: 'Settings' },
  ];

  const allItems = [...commonItems, ...roleItems, ...bottomItems];

  return (
    <aside className="w-64 min-h-screen bg-[var(--bg-secondary)] border-r border-[var(--border)] flex flex-col">
      {/* Logo */}
      <div className="p-5 flex items-center gap-3 border-b border-[var(--border)]">
        <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white">
          <Cloud size={22} />
        </div>
        <div>
          <h1 className="font-bold text-[var(--text-primary)] leading-tight">Private Cloud</h1>
          <p className="text-xs text-[var(--text-secondary)]">Storage</p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-3 space-y-1">
        {allItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-blue-600 text-white'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]'
              }`
            }
          >
            <item.icon size={18} />
            {item.label}
          </NavLink>
        ))}
      </nav>

      {/* Bottom */}
      <div className="p-3 border-t border-[var(--border)] space-y-1">
        <button
          onClick={toggleTheme}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)] transition-colors"
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
        </button>

        <div className="px-3 py-2 text-xs text-[var(--text-secondary)]">
          <div className="flex items-center gap-2 mb-1">
            <HardDrive size={14} />
            <span className="font-medium text-[var(--text-primary)]">{user?.username}</span>
          </div>
          <div className="capitalize">
            {user?.role}
            {user?.departmentName ? ` · ${user.departmentName}` : ''}
          </div>
        </div>

        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
        >
          <LogOut size={18} />
          Logout
        </button>
      </div>
    </aside>
  );
}