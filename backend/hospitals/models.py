import uuid
from django.db import models
from locations.models import Area, City, State


class HospitalType(models.TextChoices):
    GOVERNMENT = "GOVERNMENT", "Government Hospital"
    PRIVATE = "PRIVATE", "Private Hospital"
    MULTI_SPECIALITY = "MULTI_SPECIALITY", "Multi-speciality Hospital"
    GENERAL = "GENERAL", "General Hospital"
    CLINIC = "CLINIC", "Clinic"


class Hospital(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=200)
    hospital_type = models.CharField(max_length=30, choices=HospitalType.choices, default=HospitalType.MULTI_SPECIALITY)
    state = models.ForeignKey(State, on_delete=models.PROTECT, related_name="hospitals")
    city = models.ForeignKey(City, on_delete=models.PROTECT, related_name="hospitals")
    area = models.ForeignKey(Area, on_delete=models.PROTECT, related_name="hospitals")
    address = models.TextField()
    phone = models.CharField(max_length=25, blank=True, default="")
    email = models.EmailField(blank=True, default="")
    opening_time = models.TimeField(default="08:00")
    closing_time = models.TimeField(default="20:00")
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "hospitals"
        ordering = ["name"]

    def __str__(self):
        return self.name


class HospitalDepartment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    hospital = models.ForeignKey(Hospital, on_delete=models.CASCADE, related_name="departments")
    name = models.CharField(max_length=120)
    description = models.TextField(blank=True, default="")
    avg_consultation_minutes = models.PositiveIntegerField(default=10)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "hospital_departments"
        unique_together = ("hospital", "name")
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} - {self.hospital.name}"


class Doctor(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    hospital = models.ForeignKey(Hospital, on_delete=models.CASCADE, related_name="doctors")
    department = models.ForeignKey(HospitalDepartment, on_delete=models.CASCADE, related_name="doctors")
    name = models.CharField(max_length=150)
    qualification = models.CharField(max_length=150, blank=True, default="MBBS, MD")
    experience_years = models.PositiveIntegerField(default=5)
    consultation_fee = models.DecimalField(max_digits=8, decimal_places=2, default=0)
    is_available = models.BooleanField(default=True)

    class Meta:
        db_table = "doctors"
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.department.name})"


class DoctorAvailability(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    doctor = models.ForeignKey(Doctor, on_delete=models.CASCADE, related_name="availabilities")
    day_of_week = models.CharField(max_length=15, default="MON-SAT")
    start_time = models.TimeField(default="09:00")
    end_time = models.TimeField(default="17:00")
    slot_duration_minutes = models.PositiveIntegerField(default=15)
    max_tokens_per_day = models.PositiveIntegerField(default=40)
    max_tokens_per_slot = models.PositiveIntegerField(default=5)

    class Meta:
        db_table = "doctor_availabilities"
