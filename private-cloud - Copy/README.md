# Private Cloud Storage Platform

A complete private cloud storage system similar to Google Drive / Dropbox / OneDrive, with per-user private storage, 10 GB quotas, nested folders, recycle bin, and a full administrator panel.

## Features

- User registration & login (session-based, HTTP-only cookies)
- 10 GB storage quota per user, 200 MB max per file
- Nested folders & subfolders with full move/rename/delete
- Recycle Bin with 30-day retention (files still count toward quota)
- File upload (drag & drop ready), download, preview, rename, move
- Light / Dark theme
- Administrator dashboard: user management, storage analytics, audit log
- Strict ownership checks – users can never access other users' data

## Tech Stack

**Backend**
- Node.js + Express
- PostgreSQL
- bcrypt, express-session + connect-pg-simple
- Multer, node-cron

**Frontend**
- React + Vite
- Tailwind CSS
- React Router
- Lucide React icons
- Axios

## Quick Start

### 1. Prerequisites
- Node.js 18+
- PostgreSQL 14+

### 2. Database
```bash
# Create user and database (adjust if needed)
sudo -u postgres psql -c "CREATE USER clouduser WITH PASSWORD 'cloudpass' CREATEDB;"
sudo -u postgres psql -c "CREATE DATABASE cloudstorage OWNER clouduser;"
sudo -u postgres psql -d cloudstorage -c "GRANT ALL ON SCHEMA public TO clouduser;"
```

### 3. Backend
```bash
cd backend
cp .env.example .env          # edit if necessary
npm install
npm run setup                 # runs migrations + seeds admin
npm run dev                   # http://localhost:5000
```

Default admin credentials (change on first login):
- Username: `admin`
- Password: `123123123`

### 4. Frontend
```bash
cd frontend
npm install
npm install react-router-dom lucide-react axios
npm install -D tailwindcss @tailwindcss/vite
npm run dev                   # http://localhost:5173
```

The Vite dev server proxies `/api` to the backend.

## Project Structure

```
private-cloud/
├── backend/
│   ├── src/
│   │   ├── config/
│   │   ├── db/               # migrate.js, seed.js, pool.js
│   │   ├── middleware/       # auth, ownership
│   │   ├── routes/           # auth, files, folders, recycle, profile, admin
│   │   ├── services/         # storageService, quotaService
│   │   ├── jobs/             # cleanup (30-day permanent delete)
│   │   ├── app.js
│   │   └── server.js
│   ├── uploads/              # physical files (outside public)
│   └── .env
└── frontend/
    └── src/
        ├── api/
        ├── context/          # Auth + Theme
        ├── components/
        ├── pages/
        └── ...
```

## Important Notes

- Files in the Recycle Bin **continue to count** toward the 10 GB quota until permanently deleted.
- The cleanup job runs every hour and also shortly after server start.
- Never expose physical storage paths to clients.
- Admin password must be changed on first login (`must_change_password` flag).

## API Overview

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | /api/auth/register | Register |
| POST | /api/auth/login | Login |
| POST | /api/auth/logout | Logout |
| GET | /api/auth/me | Current user |
| GET | /api/profile | Profile + storage stats |
| POST | /api/files/upload | Upload files |
| GET | /api/files | List files |
| GET | /api/files/:id/download | Download |
| DELETE | /api/files/:id | Soft-delete |
| POST | /api/folders | Create folder |
| GET | /api/folders/tree | Folder tree |
| GET | /api/recycle | Recycle bin items |
| POST | /api/recycle/files/:id/restore | Restore file |
| DELETE | /api/recycle/empty | Empty recycle bin |
| GET | /api/admin/users | Admin: list users |
| GET | /api/admin/stats | Admin: storage analytics |
| GET | /api/admin/audit | Admin: audit log |

## Development Status

Backend core (auth, files, folders, recycle, admin APIs, quotas, cleanup) is implemented.
Frontend is partially scaffolded (Login, Register, Auth/Theme contexts). Dashboard, file manager UI, admin panel UI still need to be completed.

