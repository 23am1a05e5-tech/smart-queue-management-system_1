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
