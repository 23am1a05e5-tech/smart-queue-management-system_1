from django.urls import include, path
from rest_framework.routers import DefaultRouter
from banks.views import BankBranchViewSet, BankServiceViewSet, BankViewSet, ServiceCounterViewSet

router = DefaultRouter()
router.register("branches", BankBranchViewSet, basename="bank-branches")
router.register("services", BankServiceViewSet, basename="bank-services")
router.register("counters", ServiceCounterViewSet, basename="service-counters")
router.register("", BankViewSet, basename="banks")

urlpatterns = [path("", include(router.urls))]
