from rest_framework import serializers
from hospitals.models import Doctor, DoctorAvailability, Hospital, HospitalDepartment


class DoctorAvailabilitySerializer(serializers.ModelSerializer):
    doctor_name = serializers.CharField(source="doctor.name", read_only=True)
    hospital_name = serializers.CharField(source="doctor.hospital.name", read_only=True)
    department_name = serializers.CharField(source="doctor.department.name", read_only=True)

    class Meta:
        model = DoctorAvailability
        fields = [
            "id", "doctor", "doctor_name", "hospital_name", "department_name",
            "day_of_week", "start_time", "end_time",
            "slot_duration_minutes", "max_tokens_per_day", "max_tokens_per_slot",
        ]


class DoctorSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source="department.name", read_only=True)
    hospital_name = serializers.CharField(source="hospital.name", read_only=True)
    availabilities = DoctorAvailabilitySerializer(many=True, read_only=True)

    class Meta:
        model = Doctor
        fields = [
            "id", "hospital", "hospital_name", "department", "department_name",
            "name", "qualification", "experience_years", "consultation_fee",
            "is_available", "availabilities",
        ]


class HospitalDepartmentSerializer(serializers.ModelSerializer):
    hospital_name = serializers.CharField(source="hospital.name", read_only=True)
    doctors_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = HospitalDepartment
        fields = ["id", "hospital", "hospital_name", "name", "description", "avg_consultation_minutes", "is_active", "doctors_count"]


class HospitalSerializer(serializers.ModelSerializer):
    state_name = serializers.CharField(source="state.name", read_only=True)
    city_name = serializers.CharField(source="city.name", read_only=True)
    area_name = serializers.CharField(source="area.name", read_only=True)
    hospital_type_display = serializers.CharField(source="get_hospital_type_display", read_only=True)
    departments_count = serializers.IntegerField(read_only=True, default=0)
    doctors_count = serializers.IntegerField(read_only=True, default=0)
    waiting_count = serializers.IntegerField(read_only=True, default=0)
    admins_info = serializers.SerializerMethodField()

    class Meta:
        model = Hospital
        fields = [
            "id", "name", "hospital_type", "hospital_type_display",
            "state", "state_name", "city", "city_name", "area", "area_name",
            "address", "phone", "email", "opening_time", "closing_time",
            "is_active", "created_at", "departments_count", "doctors_count",
            "waiting_count", "admins_info",
        ]

    def get_admins_info(self, obj):
        return [
            {
                "id": str(ap.user_id),
                "full_name": ap.user.full_name,
                "email": ap.user.email,
                "designation": ap.designation,
            }
            for ap in obj.admins.select_related("user").all()
        ]


class HospitalDetailSerializer(HospitalSerializer):
    departments = HospitalDepartmentSerializer(many=True, read_only=True)
    doctors = DoctorSerializer(many=True, read_only=True)

    class Meta(HospitalSerializer.Meta):
        fields = HospitalSerializer.Meta.fields + ["departments", "doctors"]
