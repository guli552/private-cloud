import Sidebar from './Sidebar';

export default function Layout({ children, title }) {
  return (
    <div className="flex min-h-screen bg-[var(--bg-primary)]">
      <Sidebar />
      <main className="flex-1 overflow-auto">
        {title && (
          <header className="sticky top-0 z-10 bg-[var(--bg-secondary)]/80 backdrop-blur border-b border-[var(--border)] px-6 py-4">
            <h1 className="text-xl font-semibold text-[var(--text-primary)]">{title}</h1>
          </header>
        )}
        <div className="p-6">{children}</div>
      </main>
    </div>
  );
}