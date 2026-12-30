#!/usr/bin/env bash
set -o errexit

# 1. Build React Vite production bundle
npm --prefix frontend ci --include=dev
npm --prefix frontend run build

# 2. Install Django / Daphne dependencies
pip install -r backend/requirements.txt

# 3. Verify DB engine (no secrets printed), collect static files, and apply safe additive migrations
python backend/manage.py shell -c "from django.conf import settings; eng = settings.DATABASES['default']['ENGINE']; print('[SmartQueue DB] Active engine:', eng); eng.endswith('sqlite3') and print('[SmartQueue WARNING] SQLite is EPHEMERAL on Render! Set DATABASE_URL to your Render PostgreSQL Internal URL.')"
python backend/manage.py collectstatic --noinput
python backend/manage.py migrate --noinput

# 4. Seed initial data ONLY if the database is completely empty (safe, never overwrites existing data)
python backend/manage.py shell -c "from locations.models import State; from django.core.management import call_command; (State.objects.count() == 0) and call_command('seed_hb_data')"

# 5. Optional env-var driven Super Admin & Staff provisioning (never overwrites existing accounts or hardcodes passwords)
python backend/manage.py shell -c "
import os
from accounts.models import AdminProfile, StaffProfile, User, UserRole

adm_email = os.getenv('ADMIN_EMAIL', '').strip().lower()
adm_pw = os.getenv('ADMIN_PASSWORD', '')
if adm_email and adm_pw:
    u, created = User.objects.get_or_create(email=adm_email, defaults={'full_name': 'Super Administrator', 'role': UserRole.SUPER_ADMIN, 'is_staff': True, 'is_superuser': True, 'is_active': True})
    if created:
        u.set_password(adm_pw); u.save()
    AdminProfile.objects.get_or_create(user=u, defaults={'designation': 'Super Administrator'})

stf_email = os.getenv('STAFF_EMAIL', '').strip().lower()
stf_pw = os.getenv('STAFF_PASSWORD', '')
if stf_email and stf_pw:
    s, created = User.objects.get_or_create(email=stf_email, defaults={'full_name': 'Queue Staff', 'role': UserRole.STAFF, 'is_active': True})
    if created:
        s.set_password(stf_pw); s.save()
    StaffProfile.objects.get_or_create(user=s, defaults={'staff_type': 'HOSPITAL'})
"
