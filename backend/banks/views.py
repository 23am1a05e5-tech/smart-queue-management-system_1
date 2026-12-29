from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import viewsets
from rest_framework.permissions import AllowAny
from accounts.models import UserRole
from accounts.permissions import IsBankAdminOrSuper, IsSuperAdmin
from banks.models import Bank, BankBranch, BankService, ServiceCounter
from banks.serializers import (
    BankBranchDetailSerializer,
    BankBranchSerializer,
    BankSerializer,
    BankServiceSerializer,
    ServiceCounterSerializer,
)


def _bank_admin_scope(user):
    if (
        user
        and user.is_authenticated
        and user.role == UserRole.BANK_ADMIN
        and hasattr(user, "admin_profile")
        and user.admin_profile.bank_id
    ):
        return user.admin_profile.bank_id
    return None


class BankViewSet(viewsets.ModelViewSet):
    serializer_class = BankSerializer
    filterset_fields = ["bank_type", "is_active"]
    search_fields = ["name"]

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        return [IsBankAdminOrSuper()]

    def get_queryset(self):
        qs = Bank.objects.prefetch_related("services").annotate(
            branches_count=Count("branches", distinct=True)
        )
        scoped_id = _bank_admin_scope(self.request.user)
        if scoped_id:
            qs = qs.filter(id=scoped_id)
        return qs


class BankBranchViewSet(viewsets.ModelViewSet):
    filterset_fields = ["bank", "bank__bank_type", "state", "city", "area", "is_active"]
    search_fields = ["name", "bank__name", "ifsc_code", "address", "city__name", "area__name"]

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        return [IsBankAdminOrSuper()]

    def get_queryset(self):
        today = timezone.localdate()
        qs = (
            BankBranch.objects.select_related("bank", "state", "city", "area")
            .prefetch_related("counters", "bank__services")
            .annotate(
                counters_count=Count("counters", filter=Q(counters__is_open=True), distinct=True),
                total_counters_count=Count("counters", distinct=True),
                waiting_count=Count(
                    "tokens",
                    filter=Q(tokens__booking_date=today, tokens__status="WAITING"),
                    distinct=True,
                ),
            )
            .distinct()
        )
        scoped_id = _bank_admin_scope(self.request.user)
        if scoped_id:
            qs = qs.filter(bank_id=scoped_id)
        return qs

    def get_serializer_class(self):
        if self.action == "retrieve":
            return BankBranchDetailSerializer
        return BankBranchSerializer


class BankServiceViewSet(viewsets.ModelViewSet):
    serializer_class = BankServiceSerializer
    filterset_fields = ["bank", "branch", "is_active"]
    search_fields = ["name", "description", "bank__name", "branch__name"]
    pagination_class = None

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        return [IsBankAdminOrSuper()]

    def get_queryset(self):
        qs = BankService.objects.select_related(
            "bank", "branch", "branch__state", "branch__city", "branch__area"
        )
        scoped_id = _bank_admin_scope(self.request.user)
        if scoped_id:
            qs = qs.filter(bank_id=scoped_id)
        for_branch = (self.request.query_params.get("for_branch") or "").strip()
        if for_branch:
            br = BankBranch.objects.filter(id=for_branch).first()
            if br:
                qs = qs.filter(bank_id=br.bank_id).filter(Q(branch_id=br.id) | Q(branch__isnull=True))
            else:
                return qs.none()
        return qs


class ServiceCounterViewSet(viewsets.ModelViewSet):
    serializer_class = ServiceCounterSerializer
    filterset_fields = ["branch", "branch__bank", "service", "is_open"]
    pagination_class = None

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        return [IsBankAdminOrSuper()]

    def get_queryset(self):
        qs = ServiceCounter.objects.select_related("branch", "branch__bank", "service")
        scoped_id = _bank_admin_scope(self.request.user)
        if scoped_id:
            qs = qs.filter(branch__bank_id=scoped_id)
        return qs
