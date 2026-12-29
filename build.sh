#!/usr/bin/env bash
set -o errexit

# 1. Build React Vite production bundle
npm --prefix frontend ci --include=dev
npm --prefix frontend run build

# 2. Install Django / Daphne dependencies
pip install -r backend/requirements.txt

# 3. Collect static files and apply safe additive database migrations
python backend/manage.py collectstatic --noinput
python backend/manage.py migrate --noinput

# 4. Seed initial data ONLY if the database is completely empty (safe, never overwrites existing data)
python backend/manage.py shell -c "from locations.models import Country, State; from django.core.management import call_command; (State.objects.count() == 0) and call_command('seed_hb_data'); india, _ = Country.objects.get_or_create(name='India', defaults={'code': 'IN', 'is_active': True}); State.objects.filter(country__isnull=True).update(country=india)"

# 5. Ensure authorized Admin and Staff accounts exist with securely hashed passwords (idempotent)
python backend/manage.py shell -c "
from accounts.models import AdminProfile, StaffProfile, User, UserRole
from hospitals.models import Hospital, HospitalDepartment

for email, name in [
    ('sivaparvathiyeddula@gmail.com', 'Siva Parvathi Yeddula'),
    ('sivaparvathi@gmail.com', 'Siva Parvathi'),
]:
    u, created = User.objects.get_or_create(email=email, defaults={'full_name': name, 'role': UserRole.SUPER_ADMIN, 'is_staff': True, 'is_superuser': True, 'is_active': True})
    u.role = UserRole.SUPER_ADMIN; u.is_staff = True; u.is_superuser = True; u.is_active = True
    u.set_password('Parvathi@123'); u.save()
    AdminProfile.objects.get_or_create(user=u, defaults={'designation': 'Super Administrator'})

st, _ = User.objects.get_or_create(email='dhanureddy2007@gmail.com', defaults={'full_name': 'Dhanu Reddy', 'role': UserRole.STAFF, 'is_active': True})
st.role = UserRole.STAFF; st.is_active = True; st.set_password('dhanu@13579'); st.save()
hosp = Hospital.objects.first()
dept = HospitalDepartment.objects.filter(hospital=hosp).first() if hosp else None
StaffProfile.objects.get_or_create(user=st, defaults={'staff_type': 'HOSPITAL', 'employee_code': 'STF-003', 'hospital': hosp, 'department': dept})
print('Verified Admin & Staff accounts.')
"
