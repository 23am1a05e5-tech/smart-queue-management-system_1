from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from accounts.models import AdminProfile, CustomerProfile, StaffProfile, User, UserRole


class UserSerializer(serializers.ModelSerializer):
    assignment = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "full_name",
            "phone",
            "role",
            "is_active",
            "created_at",
            "assignment",
        ]
        read_only_fields = ["id", "created_at"]

    def get_assignment(self, obj):
        if obj.role == UserRole.HOSPITAL_ADMIN and hasattr(obj, "admin_profile"):
            ap = obj.admin_profile
            return {
                "type": "HOSPITAL",
                "hospital_id": str(ap.hospital_id) if ap.hospital_id else None,
                "hospital_name": ap.hospital.name if ap.hospital else None,
            }
        if obj.role == UserRole.BANK_ADMIN and hasattr(obj, "admin_profile"):
            ap = obj.admin_profile
            return {
                "type": "BANK",
                "bank_id": str(ap.bank_id) if ap.bank_id else None,
                "bank_name": ap.bank.name if ap.bank else None,
            }
        if obj.role == UserRole.STAFF and hasattr(obj, "staff_profile"):
            sp = obj.staff_profile
            return {
                "type": sp.staff_type,
                "employee_id": sp.employee_id,
                "hospital_id": str(sp.hospital_id) if sp.hospital_id else None,
                "hospital_name": sp.hospital.name if sp.hospital else None,
                "department_id": str(sp.department_id) if sp.department_id else None,
                "department_name": sp.department.name if sp.department else None,
                "branch_id": str(sp.bank_branch_id) if sp.bank_branch_id else None,
                "branch_name": sp.bank_branch.name if sp.bank_branch else None,
                "counter_id": str(sp.service_counter_id) if sp.service_counter_id else None,
                "counter_name": sp.service_counter.name if sp.service_counter else None,
            }
        return None


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=6)
    password_confirm = serializers.CharField(write_only=True, min_length=6)

    class Meta:
        model = User
        fields = ["id", "full_name", "email", "phone", "password", "password_confirm"]

    def validate_email(self, value):
        email = value.strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return email

    def validate(self, attrs):
        if attrs["password"] != attrs["password_confirm"]:
            raise serializers.ValidationError({"password_confirm": "Passwords do not match."})
        return attrs

    def create(self, validated_data):
        validated_data.pop("password_confirm")
        password = validated_data.pop("password")
        user = User.objects.create_user(password=password, role=UserRole.CUSTOMER, **validated_data)
        CustomerProfile.objects.create(user=user)
        return user


class AdminCreateUserSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=6)
    staff_type = serializers.ChoiceField(choices=["HOSPITAL", "BANK"], required=False)
    hospital_id = serializers.UUIDField(required=False, allow_null=True)
    department_id = serializers.UUIDField(required=False, allow_null=True)
    bank_id = serializers.UUIDField(required=False, allow_null=True)
    branch_id = serializers.UUIDField(required=False, allow_null=True)
    counter_id = serializers.UUIDField(required=False, allow_null=True)
    employee_id = serializers.CharField(required=False, allow_blank=True, default="")

    class Meta:
        model = User
        fields = [
            "id",
            "full_name",
            "email",
            "phone",
            "role",
            "password",
            "staff_type",
            "hospital_id",
            "department_id",
            "bank_id",
            "branch_id",
            "counter_id",
            "employee_id",
        ]

    def validate_email(self, value):
        email = value.strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return email

    def create(self, validated_data):
        password = validated_data.pop("password")
        staff_type = validated_data.pop("staff_type", "HOSPITAL")
        hospital_id = validated_data.pop("hospital_id", None)
        department_id = validated_data.pop("department_id", None)
        bank_id = validated_data.pop("bank_id", None)
        branch_id = validated_data.pop("branch_id", None)
        counter_id = validated_data.pop("counter_id", None)
        employee_id = validated_data.pop("employee_id", "")
        user = User.objects.create_user(password=password, **validated_data)

        if user.role == UserRole.CUSTOMER:
            CustomerProfile.objects.create(user=user)
        elif user.role in (UserRole.SUPER_ADMIN, UserRole.HOSPITAL_ADMIN, UserRole.BANK_ADMIN):
            AdminProfile.objects.create(
                user=user,
                hospital_id=hospital_id if user.role == UserRole.HOSPITAL_ADMIN else None,
                bank_id=bank_id if user.role == UserRole.BANK_ADMIN else None,
            )
        elif user.role == UserRole.STAFF:
            StaffProfile.objects.create(
                user=user,
                staff_type=staff_type,
                employee_id=employee_id,
                hospital_id=hospital_id,
                department_id=department_id,
                bank_branch_id=branch_id,
                service_counter_id=counter_id,
            )
        return user


class RoleTokenObtainPairSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        email = (attrs.get("email") or "").strip().lower()
        password = attrs.get("password") or ""
        user = User.objects.filter(email__iexact=email).first()
        if not user:
            raise serializers.ValidationError({"detail": "No account found with this email address."})
        if not user.is_active:
            raise serializers.ValidationError({"detail": "This account has been deactivated. Contact administrator."})
        if not user.check_password(password):
            raise serializers.ValidationError({"detail": "Incorrect password. Please try again."})
        if not user.role:
            user.role = UserRole.CUSTOMER
            user.save(update_fields=["role"])
        attrs["email"] = user.email
        data = super().validate(attrs)
        data["user"] = UserSerializer(user).data
        return data
