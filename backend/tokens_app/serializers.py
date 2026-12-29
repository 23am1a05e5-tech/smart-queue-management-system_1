from datetime import timedelta
from rest_framework import serializers
from tokens_app.models import DigitalToken, QRTokenReference, QueueConfig, QueueDetails, TokenHistory, TokenStatus


class QueueDetailsSerializer(serializers.ModelSerializer):
    class Meta:
        model = QueueDetails
        fields = ["queue_position", "people_ahead", "estimated_wait_minutes", "current_serving_token", "updated_at"]


class QRRefSerializer(serializers.ModelSerializer):
    class Meta:
        model = QRTokenReference
        fields = ["qr_code_hash", "qr_image_base64", "is_verified", "verified_at"]


class TokenHistorySerializer(serializers.ModelSerializer):
    changed_by_name = serializers.CharField(source="changed_by.full_name", read_only=True, default="System")

    class Meta:
        model = TokenHistory
        fields = ["id", "previous_status", "new_status", "changed_by_name", "remarks", "changed_at"]


class DigitalTokenSerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(source="customer.full_name", read_only=True)
    customer_email = serializers.CharField(source="customer.email", read_only=True)
    customer_phone = serializers.CharField(source="customer.phone", read_only=True)
    hospital_name = serializers.CharField(source="hospital.name", read_only=True, default=None)
    department_name = serializers.CharField(source="department.name", read_only=True, default=None)
    doctor_name = serializers.CharField(source="doctor.name", read_only=True, default=None)
    bank_name = serializers.CharField(source="bank_branch.bank.name", read_only=True, default=None)
    branch_name = serializers.CharField(source="bank_branch.name", read_only=True, default=None)
    bank_service_name = serializers.CharField(source="bank_service.name", read_only=True, default=None)
    counter_name = serializers.CharField(source="service_counter.name", read_only=True, default=None)
    queue_detail = QueueDetailsSerializer(read_only=True)
    qr_ref = QRRefSerializer(read_only=True)
    history = TokenHistorySerializer(many=True, read_only=True)
    no_show_deadline_at = serializers.SerializerMethodField()

    class Meta:
        model = DigitalToken
        fields = [
            "id", "token_number", "token_reference", "category",
            "customer", "customer_name", "customer_email", "customer_phone",
            "hospital", "hospital_name", "department", "department_name", "doctor", "doctor_name",
            "bank_branch", "bank_name", "branch_name", "bank_service", "bank_service_name",
            "service_counter", "counter_name",
            "queue_key", "booking_date", "booking_time_slot", "status", "notes",
            "called_at", "serving_started_at", "completed_at", "cancelled_at", "no_show_deadline_at",
            "queue_detail", "qr_ref", "history", "created_at", "updated_at",
        ]

    def get_no_show_deadline_at(self, obj):
        if obj.status != TokenStatus.CALLED or not obj.called_at:
            return None
        cfg = QueueConfig.get_solo()
        if not cfg.auto_cancel_enabled:
            return None
        return (obj.called_at + timedelta(seconds=cfg.no_show_timeout_seconds)).isoformat()
