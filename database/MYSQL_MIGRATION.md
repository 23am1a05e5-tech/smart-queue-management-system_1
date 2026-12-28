# Migrating from SQLite to MySQL 8.0

Set the following environment variables in `backend/.env`:
```env
DB_ENGINE=mysql
DB_NAME=smart_queue_hb
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_HOST=127.0.0.1
DB_PORT=3306
```
Then create the database and run migrations:
```sql
CREATE DATABASE smart_queue_hb CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```
```powershell
pip install mysqlclient
python manage.py migrate
python manage.py seed_hb_data
```
