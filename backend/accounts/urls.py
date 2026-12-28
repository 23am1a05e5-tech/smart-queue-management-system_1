from django.urls import include, path
from rest_framework.routers import DefaultRouter
from accounts.views import (
    AdminLoginView,
    CustomerLoginView,
    ForgotPasswordView,
    LogoutView,
    MeView,
    RefreshView,
    RegisterView,
    ResetPasswordView,
    StaffLoginView,
    UserManagementViewSet,
)

router = DefaultRouter()
router.register("users", UserManagementViewSet, basename="users")

urlpatterns = [
    path("register/", RegisterView.as_view()),
    path("login/", CustomerLoginView.as_view()),
    path("admin-login/", AdminLoginView.as_view()),
    path("staff-login/", StaffLoginView.as_view()),
    path("refresh/", RefreshView.as_view()),
    path("logout/", LogoutView.as_view()),
    path("me/", MeView.as_view()),
    path("forgot-password/", ForgotPasswordView.as_view()),
    path("reset-password/", ResetPasswordView.as_view()),
    path("", include(router.urls)),
]
