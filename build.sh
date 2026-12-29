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
