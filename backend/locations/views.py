from django.db.models import Count
from rest_framework import viewsets
from rest_framework.permissions import AllowAny
from accounts.permissions import IsAdminOnly, IsSuperAdmin
from locations.models import Area, City, Country, State
from locations.serializers import AreaSerializer, CitySerializer, CountrySerializer, StateSerializer


class _BaseLocationViewSet(viewsets.ModelViewSet):
    pagination_class = None

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        return [IsSuperAdmin()]


class CountryViewSet(_BaseLocationViewSet):
    serializer_class = CountrySerializer
    filterset_fields = ["is_active"]
    search_fields = ["name", "code"]

    def get_queryset(self):
        return Country.objects.annotate(states_count=Count("states", distinct=True))


class StateViewSet(_BaseLocationViewSet):
    serializer_class = StateSerializer
    filterset_fields = ["country", "is_active"]
    search_fields = ["name", "code", "country__name"]

    def get_queryset(self):
        return State.objects.select_related("country").annotate(cities_count=Count("cities", distinct=True))


class CityViewSet(_BaseLocationViewSet):
    serializer_class = CitySerializer
    filterset_fields = ["state", "is_active"]
    search_fields = ["name", "state__name"]

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        if self.action == "destroy":
            return [IsSuperAdmin()]
        return [IsAdminOnly()]

    def get_queryset(self):
        return City.objects.select_related("state").annotate(areas_count=Count("areas", distinct=True))


class AreaViewSet(_BaseLocationViewSet):
    serializer_class = AreaSerializer
    filterset_fields = ["city", "city__state", "is_active"]
    search_fields = ["name", "postal_code", "city__name"]

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        if self.action == "destroy":
            return [IsSuperAdmin()]
        return [IsAdminOnly()]

    def get_queryset(self):
        return Area.objects.select_related("city", "city__state")
