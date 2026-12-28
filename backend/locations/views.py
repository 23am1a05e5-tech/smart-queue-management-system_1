from django.db.models import Count
from rest_framework import viewsets
from rest_framework.permissions import AllowAny
from accounts.permissions import IsSuperAdmin
from locations.models import Area, City, State
from locations.serializers import AreaSerializer, CitySerializer, StateSerializer


class _BaseLocationViewSet(viewsets.ModelViewSet):
    pagination_class = None

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        return [IsSuperAdmin()]


class StateViewSet(_BaseLocationViewSet):
    serializer_class = StateSerializer
    search_fields = ["name", "code"]

    def get_queryset(self):
        return State.objects.annotate(cities_count=Count("cities", distinct=True))


class CityViewSet(_BaseLocationViewSet):
    serializer_class = CitySerializer
    filterset_fields = ["state", "is_active"]
    search_fields = ["name", "state__name"]

    def get_queryset(self):
        return City.objects.select_related("state").annotate(areas_count=Count("areas", distinct=True))


class AreaViewSet(_BaseLocationViewSet):
    serializer_class = AreaSerializer
    filterset_fields = ["city", "city__state", "is_active"]
    search_fields = ["name", "postal_code", "city__name"]

    def get_queryset(self):
        return Area.objects.select_related("city", "city__state")
