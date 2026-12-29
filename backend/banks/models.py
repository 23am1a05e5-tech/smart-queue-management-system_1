import uuid
from django.db import models
from locations.models import Area, City, State


class BankType(models.TextChoices):
    PUBLIC = "PUBLIC", "Public Sector Bank"
    PRIVATE = "PRIVATE", "Private Sector Bank"
    COOPERATIVE = "COOPERATIVE", "Cooperative Bank"


class Bank(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=200)
    bank_type = models.CharField(max_length=20, choices=BankType.choices, default=BankType.PUBLIC)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "banks"
        ordering = ["name"]

    def __str__(self):
        return self.name


class BankBranch(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    bank = models.ForeignKey(Bank, on_delete=models.CASCADE, related_name="branches")
    name = models.CharField(max_length=200)
    ifsc_code = models.CharField(max_length=20, blank=True, default="")
    state = models.ForeignKey(State, on_delete=models.PROTECT, related_name="bank_branches")
    city = models.ForeignKey(City, on_delete=models.PROTECT, related_name="bank_branches")
    area = models.ForeignKey(Area, on_delete=models.PROTECT, related_name="bank_branches")
    address = models.TextField()
    phone = models.CharField(max_length=25, blank=True, default="")
    opening_time = models.TimeField(default="09:30")
    closing_time = models.TimeField(default="16:30")
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "bank_branches"
        ordering = ["bank__name", "name"]

    def __str__(self):
        return f"{self.bank.name} - {self.name}"


class BankService(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    bank = models.ForeignKey(Bank, on_delete=models.CASCADE, related_name="services")
    branch = models.ForeignKey(
        BankBranch, null=True, blank=True, on_delete=models.SET_NULL, related_name="branch_services"
    )
    name = models.CharField(max_length=150)
    description = models.TextField(blank=True, default="")
    available_days = models.CharField(max_length=40, default="MON-SAT")
    available_time_slots = models.CharField(max_length=255, blank=True, default="")
    avg_service_minutes = models.PositiveIntegerField(default=8)
    slot_duration_minutes = models.PositiveIntegerField(default=30)
    max_tokens_per_slot = models.PositiveIntegerField(default=5)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True, null=True, blank=True)

    class Meta:
        db_table = "bank_services"
        unique_together = ("bank", "branch", "name")
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.bank.name})"


class ServiceCounter(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    branch = models.ForeignKey(BankBranch, on_delete=models.CASCADE, related_name="counters")
    name = models.CharField(max_length=80)
    service = models.ForeignKey(
        BankService, null=True, blank=True, on_delete=models.SET_NULL, related_name="counters"
    )
    is_open = models.BooleanField(default=True)

    class Meta:
        db_table = "service_counters"
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.branch.name})"
