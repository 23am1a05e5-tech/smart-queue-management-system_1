from django.urls import include, path
from rest_framework.routers import DefaultRouter
from tokens_app.views import AnalyticsView, DigitalTokenViewSet

router = DefaultRouter()
router.register("", DigitalTokenViewSet, basename="tokens")

urlpatterns = [
    path("analytics/", AnalyticsView.as_view()),
    path("", include(router.urls)),
]
