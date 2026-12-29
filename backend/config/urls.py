from django.conf import settings
from django.contrib import admin
from django.http import FileResponse, Http404, HttpResponse
from django.urls import include, path, re_path


def serve_spa(request, resource_path=""):
    dist_dir = settings.FRONTEND_DIST_DIR
    if not dist_dir.is_dir():
        return HttpResponse("SmartQueue API is running. Build frontend/dist to serve the UI.", status=200)
    if resource_path:
        candidate = (dist_dir / resource_path).resolve()
        if str(candidate).startswith(str(dist_dir.resolve())) and candidate.is_file():
            return FileResponse(open(candidate, "rb"))
        if resource_path.startswith(("api/", "django-admin/", "static/", "media/")):
            raise Http404()
    index_file = dist_dir / "index.html"
    if not index_file.is_file():
        raise Http404("frontend/dist/index.html not found.")
    return FileResponse(open(index_file, "rb"), content_type="text/html; charset=utf-8")


urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/auth/", include("accounts.urls")),
    path("api/locations/", include("locations.urls")),
    path("api/hospitals/", include("hospitals.urls")),
    path("api/banks/", include("banks.urls")),
    path("api/tokens/", include("tokens_app.urls")),
    path("api/notifications/", include("notifications.urls")),
    re_path(r"^(?P<resource_path>.*)$", serve_spa),
]
