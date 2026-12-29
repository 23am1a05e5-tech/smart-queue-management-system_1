from rest_framework import serializers
from banks.models import Bank, BankBranch, BankService, ServiceCounter


class BankServiceSerializer(serializers.ModelSerializer):
    bank_name = serializers.CharField(source="bank.name", read_only=True)
    branch_name = serializers.CharField(source="branch.name", read_only=True, default="All Branches")
    state_name = serializers.CharField(source="branch.state.name", read_only=True, default="")
    city_name = serializers.CharField(source="branch.city.name", read_only=True, default="")
    area_name = serializers.CharField(source="branch.area.name", read_only=True, default="")

    class Meta:
        model = BankService
        fields = [
            "id", "bank", "bank_name", "branch", "branch_name",
            "state_name", "city_name", "area_name",
            "name", "description", "available_days", "available_time_slots",
            "avg_service_minutes", "slot_duration_minutes", "max_tokens_per_slot",
            "is_active", "created_at",
        ]


class ServiceCounterSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source="branch.name", read_only=True)
    bank_id = serializers.UUIDField(source="branch.bank_id", read_only=True)
    bank_name = serializers.CharField(source="branch.bank.name", read_only=True)
    service_name = serializers.CharField(source="service.name", read_only=True, default=None)

    class Meta:
        model = ServiceCounter
        fields = ["id", "bank_id", "bank_name", "branch", "branch_name", "name", "service", "service_name", "is_open"]


class BankBranchSerializer(serializers.ModelSerializer):
    bank_name = serializers.CharField(source="bank.name", read_only=True)
    bank_type = serializers.CharField(source="bank.bank_type", read_only=True)
    bank_type_display = serializers.CharField(source="bank.get_bank_type_display", read_only=True)
    state_name = serializers.CharField(source="state.name", read_only=True)
    city_name = serializers.CharField(source="city.name", read_only=True)
    area_name = serializers.CharField(source="area.name", read_only=True)
    counters_count = serializers.IntegerField(read_only=True, default=0)
    total_counters_count = serializers.IntegerField(read_only=True, default=0)
    waiting_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = BankBranch
        fields = [
            "id", "bank", "bank_name", "bank_type", "bank_type_display",
            "name", "ifsc_code", "state", "state_name", "city", "city_name",
            "area", "area_name", "address", "phone", "opening_time", "closing_time",
            "is_active", "counters_count", "total_counters_count", "waiting_count",
        ]


class BankBranchDetailSerializer(BankBranchSerializer):
    counters = ServiceCounterSerializer(many=True, read_only=True)
    services = serializers.SerializerMethodField()

    class Meta(BankBranchSerializer.Meta):
        fields = BankBranchSerializer.Meta.fields + ["counters", "services"]

    def get_services(self, obj):
        return BankServiceSerializer(obj.bank.services.filter(is_active=True), many=True).data


class BankSerializer(serializers.ModelSerializer):
    bank_type_display = serializers.CharField(source="get_bank_type_display", read_only=True)
    branches_count = serializers.IntegerField(read_only=True, default=0)
    services = BankServiceSerializer(many=True, read_only=True)

    class Meta:
        model = Bank
        fields = ["id", "name", "bank_type", "bank_type_display", "is_active", "created_at", "branches_count", "services"]
