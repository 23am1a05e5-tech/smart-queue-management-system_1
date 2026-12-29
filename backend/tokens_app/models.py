import uuid
from django.db import models
from accounts.models import User
from banks.models import BankBranch, BankService, ServiceCounter
from hospitals.models import Doctor, Hospital, HospitalDepartment


class TokenCategory(models.TextChoices):
    HOSPITAL = "HOSPITAL", "Hospital"
    BANK = "BANK", "Bank"


class TokenStatus(models.TextChoices):
    WAITING = "WAITING", "Waiting"
    CALLED = "CALLED", "Called"
    ARRIVED = "ARRIVED", "Arrived"
    SERVING = "SERVING", "Serving"
    COMPLETED = "COMPLETED", "Completed"
    SKIPPED = "SKIPPED", "Skipped"
    NO_SHOW = "NO_SHOW", "No Show"
    CANCELLED = "CANCELLED", "Cancelled"


class DailyTokenCounter(models.Model):
    """Tracks daily sequential token numbering separately per Hospital/Bank queue."""

    queue_key = models.CharField(max_length=120)
    booking_date = models.DateField()
    last_number = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "daily_token_counters"
        unique_together = ("queue_key", "booking_date")


class DigitalToken(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    token_number = models.CharField(max_length=20, db_index=True)  # e.g. H001, B001
    token_reference = models.CharField(max_length=64, unique=True, db_index=True)
    category = models.CharField(max_length=15, choices=TokenCategory.choices, db_index=True)
    customer = models.ForeignKey(User, on_delete=models.CASCADE, related_name="digital_tokens")

    # Hospital queue fields (nullable for Bank tokens)
    hospital = models.ForeignKey(
        Hospital, null=True, blank=True, on_delete=models.CASCADE, related_name="tokens"
    )
    department = models.ForeignKey(
        HospitalDepartment, null=True, blank=True, on_delete=models.SET_NULL, related_name="tokens"
    )
    doctor = models.ForeignKey(
        Doctor, null=True, blank=True, on_delete=models.SET_NULL, related_name="tokens"
    )

    # Bank queue fields (nullable for Hospital tokens)
    bank_branch = models.ForeignKey(
        BankBranch, null=True, blank=True, on_delete=models.CASCADE, related_name="tokens"
    )
    bank_service = models.ForeignKey(
        BankService, null=True, blank=True, on_delete=models.SET_NULL, related_name="tokens"
    )
    service_counter = models.ForeignKey(
        ServiceCounter, null=True, blank=True, on_delete=models.SET_NULL, related_name="tokens"
    )

    queue_key = models.CharField(max_length=120, db_index=True)
    booking_date = models.DateField(db_index=True)
    booking_time_slot = models.CharField(max_length=30, default="09:00 AM - 09:30 AM")
    status = models.CharField(
        max_length=20, choices=TokenStatus.choices, default=TokenStatus.WAITING, db_index=True
    )
    called_at = models.DateTimeField(null=True, blank=True)
    arrived_at = models.DateTimeField(null=True, blank=True)
    no_show_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    serving_started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "digital_tokens"
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.token_number} ({self.category} - {self.status})"


class QueueDetails(models.Model):
    token = models.OneToOneField(DigitalToken, on_delete=models.CASCADE, related_name="queue_detail")
    queue_position = models.PositiveIntegerField(default=1)
    people_ahead = models.PositiveIntegerField(default=0)
    estimated_wait_minutes = models.PositiveIntegerField(default=0)
    current_serving_token = models.CharField(max_length=20, blank=True, default="")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "queue_details"


class TokenHistory(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    token = models.ForeignKey(DigitalToken, on_delete=models.CASCADE, related_name="history")
    previous_status = models.CharField(max_length=20, blank=True, default="")
    new_status = models.CharField(max_length=20)
    changed_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)
    remarks = models.CharField(max_length=255, blank=True, default="")
    changed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "token_history"
        ordering = ["-changed_at"]


class QRTokenReference(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    token = models.OneToOneField(DigitalToken, on_delete=models.CASCADE, related_name="qr_ref")
    qr_code_hash = models.CharField(max_length=128, unique=True, db_index=True)
    qr_image_base64 = models.TextField(blank=True, default="")
    is_verified = models.BooleanField(default=False)
    verified_at = models.DateTimeField(null=True, blank=True)
    verified_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)

    class Meta:
        db_table = "qr_token_references"


class QueueConfig(models.Model):
    """Configurable queue automation settings (single row id=1)."""

    no_show_timeout_seconds = models.PositiveIntegerField(default=180)
    no_show_grace_seconds = models.PositiveIntegerField(default=120)
    auto_cancel_enabled = models.BooleanField(default=False)
    sms_enabled = models.BooleanField(default=True)
    lunch_start_time = models.CharField(max_length=5, default="12:30")
    lunch_end_time = models.CharField(max_length=5, default="13:30")
    closing_time = models.CharField(max_length=5, default="21:30")
    bank_closing_time = models.CharField(max_length=5, default="18:00")
    last_dinner_announced_date = models.DateField(null=True, blank=True)
    last_closing_announced_date = models.DateField(null=True, blank=True)
    last_bank_closing_announced_date = models.DateField(null=True, blank=True)
    tv_announcements_paused = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "queue_configs"

    @classmethod
    def get_solo(cls):
        obj, _ = cls.objects.get_or_create(
            pk=1,
            defaults={
                "no_show_timeout_seconds": 180,
                "no_show_grace_seconds": 120,
                "auto_cancel_enabled": False,
                "sms_enabled": True,
            },
        )
        return obj


class NoShowHistory(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    token = models.ForeignKey(DigitalToken, on_delete=models.CASCADE, related_name="no_show_records")
    auto_detected = models.BooleanField(default=False)
    reason = models.CharField(max_length=255, default="Customer did not arrive after being called.")
    action_taken = models.CharField(max_length=40, default="PENDING")  # PENDING, RECALLED, REQUEUED
    handled_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "no_show_history"
        ordering = ["-created_at"]


class SMSNotification(models.Model):
    STATUS_CHOICES = [
        ("PENDING", "Pending"),
        ("SENT", "Sent"),
        ("LOGGED", "Logged (No Gateway Key)"),
        ("FAILED", "Failed"),
    ]
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    token = models.ForeignKey(DigitalToken, null=True, blank=True, on_delete=models.SET_NULL, related_name="sms_logs")
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="sms_notifications")
    phone = models.CharField(max_length=30, blank=True, default="")
    event_type = models.CharField(max_length=30)  # CALLED, RECALLED, NO_SHOW, COMPLETED
    message = models.TextField()
    provider = models.CharField(max_length=20, default="CONSOLE")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="LOGGED")
    error_message = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "sms_notifications"
        ordering = ["-created_at"]
