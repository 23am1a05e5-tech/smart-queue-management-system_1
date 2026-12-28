import uuid
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models


class UserRole(models.TextChoices):
    SUPER_ADMIN = "SUPER_ADMIN", "Super Admin"
    HOSPITAL_ADMIN = "HOSPITAL_ADMIN", "Hospital Admin"
    BANK_ADMIN = "BANK_ADMIN", "Bank Admin"
    STAFF = "STAFF", "Staff"
    CUSTOMER = "CUSTOMER", "Customer"


class UserManager(BaseUserManager):
    def create_user(self, email, full_name, password=None, role=UserRole.CUSTOMER, **extra_fields):
        if not email:
            raise ValueError("Email address is required.")
        email = self.normalize_email(email).lower()
        user = self.model(email=email, full_name=full_name.strip(), role=role, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, full_name="Super Admin", password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        return self.create_user(email, full_name, password, role=UserRole.SUPER_ADMIN, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True, db_index=True)
    full_name = models.CharField(max_length=150)
    phone = models.CharField(max_length=20, blank=True, default="")
    role = models.CharField(max_length=20, choices=UserRole.choices, default=UserRole.CUSTOMER, db_index=True)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["full_name"]

    objects = UserManager()

    class Meta:
        db_table = "users"
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.full_name} ({self.email} - {self.role})"


class CustomerProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="customer_profile")
    date_of_birth = models.DateField(null=True, blank=True)
    gender = models.CharField(max_length=20, blank=True, default="")
    address = models.TextField(blank=True, default="")
    emergency_contact = models.CharField(max_length=20, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "customer_profiles"


class AdminProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="admin_profile")
    designation = models.CharField(max_length=100, default="Administrator")
    hospital = models.ForeignKey(
        "hospitals.Hospital", null=True, blank=True, on_delete=models.SET_NULL, related_name="admins"
    )
    bank = models.ForeignKey(
        "banks.Bank", null=True, blank=True, on_delete=models.SET_NULL, related_name="admins"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "admin_profiles"


class StaffProfile(models.Model):
    STAFF_TYPE_CHOICES = [("HOSPITAL", "Hospital"), ("BANK", "Bank")]
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="staff_profile")
    staff_type = models.CharField(max_length=20, choices=STAFF_TYPE_CHOICES)
    employee_id = models.CharField(max_length=40, blank=True, default="")
    hospital = models.ForeignKey(
        "hospitals.Hospital", null=True, blank=True, on_delete=models.SET_NULL, related_name="staff_members"
    )
    department = models.ForeignKey(
        "hospitals.HospitalDepartment", null=True, blank=True, on_delete=models.SET_NULL, related_name="staff_members"
    )
    bank_branch = models.ForeignKey(
        "banks.BankBranch", null=True, blank=True, on_delete=models.SET_NULL, related_name="staff_members"
    )
    service_counter = models.ForeignKey(
        "banks.ServiceCounter", null=True, blank=True, on_delete=models.SET_NULL, related_name="staff_members"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "staff_profiles"
