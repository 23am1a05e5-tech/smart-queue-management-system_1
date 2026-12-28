from django.urls import include, path
from rest_framework.routers import DefaultRouter
from locations.views import AreaViewSet, CityViewSet, StateViewSet

router = DefaultRouter()
router.register("states", StateViewSet, basename="states")
router.register("cities", CityViewSet, basename="cities")
router.register("areas", AreaViewSet, basename="areas")

urlpatterns = [path("", include(router.urls))]
