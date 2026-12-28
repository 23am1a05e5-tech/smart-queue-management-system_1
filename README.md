# Smart Queue Management System — Hospitals & Banks

Final-Year B.Tech CSE Project: **Smart Queue Management System with Digital Token Booking and Real-Time Queue Tracking for Hospitals and Banks**.

## Service Categories (Strictly Two)
1. **Hospitals** (`H001`, `H002`, ...) — Government, Private, Multi-speciality, General, Clinics; 9 departments; doctors & availability.
2. **Banks** (`B001`, `B002`, ...) — Public Sector, Private Sector, Cooperative; branches, counters, 8 banking services (no real financial transactions).

## Test Login Credentials
| Role | Email | Password | Login URL |
|---|---|---|---|
| **Super Admin** | `superadmin@smartqueue.in` | `Admin@123` | `/admin/login` |
| **Hospital Admin** | `hospitaladmin@smartqueue.in` | `Hospital@123` | `/admin/login` |
| **Bank Admin** | `bankadmin@smartqueue.in` | `Bank@123` | `/admin/login` |
| **Hospital Staff** | `hstaff@smartqueue.in` | `Staff@123` | `/staff/login` |
| **Bank Staff** | `bstaff@smartqueue.in` | `Staff@123` | `/staff/login` |
| **Customer** | `customer@smartqueue.in` | `Customer@123` | `/login` |

## Folder Structure
- `backend/` — Django + DRF + Channels (WebSockets) + JWT + QR generation + SQLite (MySQL-ready)
- `frontend/` — React 18 + Vite + Bootstrap 5 + Chart.js + Axios + React Router
- `database/` — MySQL migration guide (`MYSQL_MIGRATION.md`)

## Running Locally (Windows PowerShell)
### Backend (Port 8000)
```powershell
cd backend
python -m venv venv
.\venv\Scripts\pip install -r requirements.txt
.\venv\Scripts\python manage.py migrate
.\venv\Scripts\python manage.py seed_hb_data
.\venv\Scripts\daphne -b 0.0.0.0 -p 8000 config.asgi:application
```

### Frontend (Port 5173)
```powershell
cd frontend
npm.cmd install
npm.cmd run dev -- --port 5173 --host 0.0.0.0
```

Open **http://localhost:5173/** in your browser.
