from rest_framework.permissions import BasePermission
from accounts.models import UserRole


class IsSuperAdmin(BasePermission):
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.role == UserRole.SUPER_ADMIN)


class IsHospitalAdminOrSuper(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role in (UserRole.SUPER_ADMIN, UserRole.HOSPITAL_ADMIN)
        )


class IsBankAdminOrSuper(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role in (UserRole.SUPER_ADMIN, UserRole.BANK_ADMIN)
        )


class IsAdminOnly(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role
            in (
                UserRole.SUPER_ADMIN,
                UserRole.HOSPITAL_ADMIN,
                UserRole.BANK_ADMIN,
            )
        )


class IsStaffOrAdmin(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role
            in (
                UserRole.SUPER_ADMIN,
                UserRole.HOSPITAL_ADMIN,
                UserRole.BANK_ADMIN,
                UserRole.STAFF,
            )
        )
