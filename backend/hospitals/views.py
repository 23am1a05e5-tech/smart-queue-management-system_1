from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import viewsets
from rest_framework.permissions import AllowAny
from accounts.models import UserRole
from accounts.permissions import IsHospitalAdminOrSuper, IsSuperAdmin
from hospitals.models import Doctor, DoctorAvailability, Hospital, HospitalDepartment
from hospitals.serializers import (
    DoctorAvailabilitySerializer,
    DoctorSerializer,
    HospitalDepartmentSerializer,
    HospitalDetailSerializer,
    HospitalSerializer,
)


def _hospital_admin_scope(user):
    if (
        user
        and user.is_authenticated
        and user.role == UserRole.HOSPITAL_ADMIN
        and hasattr(user, "admin_profile")
        and user.admin_profile.hospital_id
    ):
        return user.admin_profile.hospital_id
    return None


class HospitalViewSet(viewsets.ModelViewSet):
    filterset_fields = ["state", "city", "area", "hospital_type", "is_active"]
    search_fields = ["name", "address", "city__name", "area__name", "departments__name"]

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        if self.action == "destroy":
            return [IsSuperAdmin()]
        return [IsHospitalAdminOrSuper()]

    def get_queryset(self):
        today = timezone.localdate()
        qs = (
            Hospital.objects.select_related("state", "city", "area")
            .prefetch_related("departments", "doctors", "doctors__availabilities", "admins", "admins__user")
            .annotate(
                departments_count=Count("departments", filter=Q(departments__is_active=True), distinct=True),
                doctors_count=Count("doctors", filter=Q(doctors__is_available=True), distinct=True),
                waiting_count=Count(
                    "tokens",
                    filter=Q(tokens__booking_date=today, tokens__status="WAITING"),
                    distinct=True,
                ),
            )
            .distinct()
        )
        scoped_id = _hospital_admin_scope(self.request.user)
        if scoped_id:
            qs = qs.filter(id=scoped_id)
        return qs

    def get_serializer_class(self):
        if self.action == "retrieve":
            return HospitalDetailSerializer
        return HospitalSerializer


class HospitalDepartmentViewSet(viewsets.ModelViewSet):
    serializer_class = HospitalDepartmentSerializer
    filterset_fields = ["hospital", "is_active"]
    search_fields = ["name", "hospital__name"]
    pagination_class = None

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        return [IsHospitalAdminOrSuper()]

    def get_queryset(self):
        qs = HospitalDepartment.objects.select_related("hospital").annotate(
            doctors_count=Count("doctors", distinct=True)
        )
        scoped_id = _hospital_admin_scope(self.request.user)
        if scoped_id:
            qs = qs.filter(hospital_id=scoped_id)
        return qs


class DoctorViewSet(viewsets.ModelViewSet):
    serializer_class = DoctorSerializer
    filterset_fields = ["hospital", "department", "is_available"]
    search_fields = ["name", "qualification", "department__name"]
    pagination_class = None

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        return [IsHospitalAdminOrSuper()]

    def get_queryset(self):
        qs = Doctor.objects.select_related("hospital", "department").prefetch_related("availabilities")
        scoped_id = _hospital_admin_scope(self.request.user)
        if scoped_id:
            qs = qs.filter(hospital_id=scoped_id)
        return qs


class DoctorAvailabilityViewSet(viewsets.ModelViewSet):
    serializer_class = DoctorAvailabilitySerializer
    filterset_fields = ["doctor"]
    queryset = DoctorAvailability.objects.select_related("doctor")
    pagination_class = None

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        return [IsHospitalAdminOrSuper()]
