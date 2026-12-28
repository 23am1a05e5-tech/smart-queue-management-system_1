from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/auth/", include("accounts.urls")),
    path("api/locations/", include("locations.urls")),
    path("api/hospitals/", include("hospitals.urls")),
    path("api/banks/", include("banks.urls")),
    path("api/tokens/", include("tokens_app.urls")),
    path("api/notifications/", include("notifications.urls")),
]
