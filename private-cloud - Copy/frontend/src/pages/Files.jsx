import { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import api from '../api/client';
import Layout from '../components/Layout';
import StorageBar from '../components/StorageBar';
import {
  Folder,
  File,
  Upload,
  FolderPlus,
  Grid3X3,
  List,
  Search,
  MoreVertical,
  Download,
  Trash2,
  Pencil,
  ChevronRight,
  Home,
  X,
  Loader2,
} from 'lucide-react';

function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

export default function Files() {
  const { folderId } = useParams();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [folders, setFolders] = useState([]);
  const [files, setFiles] = useState([]);
  const [path, setPath] = useState([]);
  const [storage, setStorage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'list'
  const [search, setSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [menuOpen, setMenuOpen] = useState(null); // id of open menu
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (folderId) params.folderId = folderId;
      if (search) params.search = search;

      const [foldersRes, filesRes, profileRes] = await Promise.all([
        api.get('/folders', { params: { parentFolderId: folderId || undefined, search: search || undefined } }),
        api.get('/files', { params }),
        api.get('/profile'),
      ]);

      setFolders(foldersRes.data.folders || []);
      setFiles(filesRes.data.files || []);
      setStorage(profileRes.data.storage);

      if (folderId) {
        const pathRes = await api.get(`/folders/${folderId}/path`);
        setPath(pathRes.data.path || []);
      } else {
        setPath([]);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load files');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [folderId]);

  // Search with debounce
  useEffect(() => {
    const t = setTimeout(() => {
      loadData();
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const handleUpload = async (e) => {
    const selected = e.target.files;
    if (!selected || selected.length === 0) return;

    setUploading(true);
    setError('');
    const formData = new FormData();
    for (let i = 0; i < selected.length; i++) {
      formData.append('files', selected[i]);
    }
    if (folderId) formData.append('folderId', folderId);

    try {
      await api.post('/files/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      await loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreateFolder = async (e) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;

    try {
      await api.post('/folders', {
        name: newFolderName.trim(),
        parentFolderId: folderId || null,
      });
      setNewFolderName('');
      setShowNewFolder(false);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create folder');
    }
  };

  const handleDeleteFile = async (id) => {
    if (!confirm('Move this file to Recycle Bin?')) return;
    try {
      await api.delete(`/files/${id}`);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Delete failed');
    }
    setMenuOpen(null);
  };

  const handleDeleteFolder = async (id) => {
    if (!confirm('Move this folder and its contents to Recycle Bin?')) return;
    try {
      await api.delete(`/folders/${id}`);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Delete failed');
    }
    setMenuOpen(null);
  };

  const handleDownload = (fileId, name) => {
    window.open(`/api/files/${fileId}/download`, '_blank');
    setMenuOpen(null);
  };

  const handleRenameFile = async (id, currentName) => {
    const name = prompt('New file name:', currentName);
    if (!name || name === currentName) return;
    try {
      await api.patch(`/files/${id}/rename`, { name });
      await loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Rename failed');
    }
    setMenuOpen(null);
  };

  const handleRenameFolder = async (id, currentName) => {
    const name = prompt('New folder name:', currentName);
    if (!name || name === currentName) return;
    try {
      await api.patch(`/folders/${id}/rename`, { name });
      await loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Rename failed');
    }
    setMenuOpen(null);
  };

  return (
    <Layout title="My Files">
      {/* Storage bar */}
      {storage && (
        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-4 mb-6">
          <StorageBar used={storage.used} max={storage.max} />
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white px-4 py-2 rounded-xl text-sm font-medium transition-colors"
        >
          {uploading ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
          {uploading ? 'Uploading...' : 'Upload'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={handleUpload}
        />

        <button
          onClick={() => setShowNewFolder(true)}
          className="flex items-center gap-2 bg-[var(--bg-secondary)] border border-[var(--border)] hover:bg-[var(--bg-tertiary)] text-[var(--text-primary)] px-4 py-2 rounded-xl text-sm font-medium transition-colors"
        >
          <FolderPlus size={16} />
          New Folder
        </button>

        <div className="flex-1" />

        {/* Search */}
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search files..."
            className="pl-9 pr-4 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 w-48"
          />
        </div>

        {/* View toggle */}
        <div className="flex border border-[var(--border)] rounded-xl overflow-hidden">
          <button
            onClick={() => setViewMode('grid')}
            className={`p-2 ${viewMode === 'grid' ? 'bg-blue-600 text-white' : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'}`}
          >
            <Grid3X3 size={16} />
          </button>
          <button
            onClick={() => setViewMode('list')}
            className={`p-2 ${viewMode === 'list' ? 'bg-blue-600 text-white' : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'}`}
          >
            <List size={16} />
          </button>
        </div>
      </div>

      {/* Breadcrumb */}
      <div className="flex items-center gap-1 text-sm mb-4 flex-wrap">
        <Link
          to="/files"
          className="flex items-center gap-1 text-[var(--text-secondary)] hover:text-blue-600"
        >
          <Home size={14} />
          My Files
        </Link>
        {path.map((p) => (
          <span key={p.id} className="flex items-center gap-1">
            <ChevronRight size={14} className="text-[var(--text-secondary)]" />
            <Link
              to={`/files/${p.id}`}
              className="text-[var(--text-secondary)] hover:text-blue-600"
            >
              {p.name}
            </Link>
          </span>
        ))}
      </div>

      {/* Error */}
      {error && (
        <div className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm rounded-xl px-4 py-3 mb-4 flex justify-between items-center">
          <span>{error}</span>
          <button onClick={() => setError('')}>
            <X size={16} />
          </button>
        </div>
      )}

      {/* New Folder Modal */}
      {showNewFolder && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <form
            onSubmit={handleCreateFolder}
            className="bg-[var(--bg-secondary)] rounded-2xl p-6 w-full max-w-sm border border-[var(--border)] shadow-xl"
          >
            <h3 className="font-semibold text-[var(--text-primary)] mb-4">New Folder</h3>
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              autoFocus
              placeholder="Folder name"
              className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500 mb-4"
            />
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => {
                  setShowNewFolder(false);
                  setNewFolderName('');
                }}
                className="px-4 py-2 rounded-xl text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-sm bg-blue-600 text-white hover:bg-blue-700"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center h-48">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600"></div>
        </div>
      ) : folders.length === 0 && files.length === 0 ? (
        <div className="text-center py-16">
          <Folder size={48} className="mx-auto text-[var(--text-secondary)] mb-4 opacity-50" />
          <p className="text-[var(--text-secondary)]">This folder is empty</p>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Upload files or create a new folder
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        /* ========== GRID VIEW ========== */
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
          {folders.map((folder) => (
            <div
              key={folder.id}
              className="group relative bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-4 hover:border-blue-400 transition-colors cursor-pointer"
              onClick={() => navigate(`/files/${folder.id}`)}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenuOpen(folder.id);
              }}
            >
              <div className="flex flex-col items-center text-center">
                <Folder size={40} className="text-amber-400 mb-2" fill="currentColor" />
                <p className="text-sm font-medium text-[var(--text-primary)] truncate w-full">
                  {folder.name}
                </p>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(menuOpen === folder.id ? null : folder.id);
                }}
                className="absolute top-2 right-2 p-1 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-tertiary)]"
              >
                <MoreVertical size={16} className="text-[var(--text-secondary)]" />
              </button>
              {menuOpen === folder.id && (
                <div className="absolute right-2 top-10 z-20 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl shadow-lg py-1 w-36">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRenameFolder(folder.id, folder.name);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
                  >
                    <Pencil size={14} /> Rename
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteFolder(folder.id);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20"
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              )}
            </div>
          ))}

          {files.map((file) => (
            <div
              key={file.id}
              className="group relative bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl p-4 hover:border-blue-400 transition-colors"
            >
              <div className="flex flex-col items-center text-center">
                <File size={40} className="text-blue-400 mb-2" />
                <p className="text-sm font-medium text-[var(--text-primary)] truncate w-full">
                  {file.original_name}
                </p>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  {formatSize(file.size)}
                </p>
              </div>
              <button
                onClick={() => setMenuOpen(menuOpen === file.id ? null : file.id)}
                className="absolute top-2 right-2 p-1 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-tertiary)]"
              >
                <MoreVertical size={16} className="text-[var(--text-secondary)]" />
              </button>
              {menuOpen === file.id && (
                <div className="absolute right-2 top-10 z-20 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl shadow-lg py-1 w-36">
                  <button
                    onClick={() => handleDownload(file.id, file.original_name)}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
                  >
                    <Download size={14} /> Download
                  </button>
                  <button
                    onClick={() => handleRenameFile(file.id, file.original_name)}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
                  >
                    <Pencil size={14} /> Rename
                  </button>
                  <button
                    onClick={() => handleDeleteFile(file.id)}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20"
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        /* ========== LIST VIEW ========== */
        <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-[var(--text-secondary)]">
                <th className="text-left px-4 py-3 font-medium">Name</th>
                <th className="text-left px-4 py-3 font-medium hidden sm:table-cell">Size</th>
                <th className="text-left px-4 py-3 font-medium hidden md:table-cell">Modified</th>
                <th className="w-10"></th>
              </tr>
            </thead>
            <tbody>
              {folders.map((folder) => (
                <tr
                  key={folder.id}
                  className="border-b border-[var(--border)] hover:bg-[var(--bg-tertiary)] cursor-pointer"
                  onClick={() => navigate(`/files/${folder.id}`)}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Folder size={18} className="text-amber-400" fill="currentColor" />
                      <span className="font-medium text-[var(--text-primary)]">{folder.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[var(--text-secondary)] hidden sm:table-cell">—</td>
                  <td className="px-4 py-3 text-[var(--text-secondary)] hidden md:table-cell">
                    {new Date(folder.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-2">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(menuOpen === folder.id ? null : folder.id);
                      }}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-primary)]"
                    >
                      <MoreVertical size={16} className="text-[var(--text-secondary)]" />
                    </button>
                  </td>
                </tr>
              ))}
              {files.map((file) => (
                <tr
                  key={file.id}
                  className="border-b border-[var(--border)] hover:bg-[var(--bg-tertiary)]"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <File size={18} className="text-blue-400" />
                      <span className="font-medium text-[var(--text-primary)]">
                        {file.original_name}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[var(--text-secondary)] hidden sm:table-cell">
                    {formatSize(file.size)}
                  </td>
                  <td className="px-4 py-3 text-[var(--text-secondary)] hidden md:table-cell">
                    {new Date(file.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-2 relative">
                    <button
                      onClick={() => setMenuOpen(menuOpen === file.id ? null : file.id)}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-primary)]"
                    >
                      <MoreVertical size={16} className="text-[var(--text-secondary)]" />
                    </button>
                    {menuOpen === file.id && (
                      <div className="absolute right-8 top-0 z-20 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl shadow-lg py-1 w-36">
                        <button
                          onClick={() => handleDownload(file.id)}
                          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
                        >
                          <Download size={14} /> Download
                        </button>
                        <button
                          onClick={() => handleRenameFile(file.id, file.original_name)}
                          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
                        >
                          <Pencil size={14} /> Rename
                        </button>
                        <button
                          onClick={() => handleDeleteFile(file.id)}
                          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20"
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      </div>
                    )}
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