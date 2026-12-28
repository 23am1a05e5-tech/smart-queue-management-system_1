from django.urls import include, path
from rest_framework.routers import DefaultRouter
from hospitals.views import (
    DoctorAvailabilityViewSet,
    DoctorViewSet,
    HospitalDepartmentViewSet,
    HospitalViewSet,
)

router = DefaultRouter()
router.register("departments", HospitalDepartmentViewSet, basename="hospital-departments")
router.register("doctors", DoctorViewSet, basename="hospital-doctors")
router.register("availability", DoctorAvailabilityViewSet, basename="doctor-availability")
router.register("", HospitalViewSet, basename="hospitals")

urlpatterns = [path("", include(router.urls))]
