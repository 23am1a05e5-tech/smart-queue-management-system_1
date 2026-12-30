from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User, UserRole
from accounts.permissions import IsAdminOnly, IsStaffOrAdmin
from banks.models import Bank, BankBranch, BankService, ServiceCounter
from hospitals.models import Doctor, DoctorAvailability, Hospital, HospitalDepartment
from tokens_app.models import DigitalToken, NoShowHistory, QRTokenReference, QueueConfig, SMSNotification, TokenCategory, TokenStatus
from tokens_app.serializers import DigitalTokenSerializer
from tokens_app.services import (
    book_digital_token,
    get_service_schedule_status,
    process_queue_timers,
    recall_token,
    transition_token,
)


DEFAULT_SLOTS = [
    "09:00 AM - 09:30 AM",
    "09:30 AM - 10:00 AM",
    "10:00 AM - 10:30 AM",
    "10:30 AM - 11:00 AM",
    "11:00 AM - 11:30 AM",
    "11:30 AM - 12:00 PM",
    "02:00 PM - 02:30 PM",
    "02:30 PM - 03:00 PM",
    "03:00 PM - 03:30 PM",
    "04:00 PM - 04:30 PM",
]


def _fmt_12h(total_minutes):
    h24 = (total_minutes // 60) % 24
    m = total_minutes % 60
    suffix = "PM" if h24 >= 12 else "AM"
    h12 = 12 if h24 % 12 == 0 else h24 % 12
    return f"{h12:02d}:{m:02d} {suffix}"


def _parse_hhmm_min(val, fallback):
    try:
        h, m = str(val or "").split(":")[:2]
        return int(h) * 60 + int(m)
    except Exception:
        return fallback


def _build_range_slots(start_time, end_time, step_minutes, skip_ranges=None):
    if not start_time or not end_time:
        return list(DEFAULT_SLOTS)
    start_m = start_time.hour * 60 + start_time.minute
    end_m = end_time.hour * 60 + end_time.minute
    step = max(10, int(step_minutes or 30))
    out = []
    cur = start_m
    while cur + step <= end_m:
        slot_end = cur + step
        if skip_ranges and any(cur < br_end and slot_end > br_start for br_start, br_end in skip_ranges):
            cur += step
            continue
        out.append(f"{_fmt_12h(cur)} - {_fmt_12h(slot_end)}")
        cur += step
    return out


def _hospital_break_ranges():
    cfg = QueueConfig.get_solo()
    ls = _parse_hhmm_min(cfg.lunch_start_time, 12 * 60 + 30)
    le = _parse_hhmm_min(cfg.lunch_end_time, 13 * 60 + 30)
    return [(ls, le)]


def _build_hospital_session_slots(step_minutes=30):
    """Generate 30-min hospital slots across morning (8:00-12:30) and afternoon/evening (13:30-21:30), including 7:30-8:30 PM."""
    cfg = QueueConfig.get_solo()
    ls = _parse_hhmm_min(cfg.lunch_start_time, 12 * 60 + 30)
    le = _parse_hhmm_min(cfg.lunch_end_time, 13 * 60 + 30)
    cl = _parse_hhmm_min(cfg.closing_time, 21 * 60 + 30)
    step = max(15, int(step_minutes or 30))
    sessions = [(8 * 60, ls), (le, cl)]
    out = []
    for s_start, s_end in sessions:
        cur = s_start
        while cur + step <= s_end:
            out.append(f"{_fmt_12h(cur)} - {_fmt_12h(cur + step)}")
            cur += step
    return list(dict.fromkeys(out)) or list(DEFAULT_SLOTS)


def _get_slot_capacity(category, doctor=None, bank_service=None):
    if category == TokenCategory.HOSPITAL and doctor is not None:
        av = DoctorAvailability.objects.filter(doctor=doctor).first()
        if av and av.max_tokens_per_slot:
            return av.max_tokens_per_slot
    if category == TokenCategory.BANK and bank_service is not None:
        if bank_service.max_tokens_per_slot:
            return bank_service.max_tokens_per_slot
    return 5


class DigitalTokenViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = DigitalTokenSerializer
    filterset_fields = ["category", "status", "booking_date", "hospital", "department", "bank_branch", "bank_service"]
    search_fields = ["token_number", "token_reference", "customer__full_name", "customer__email"]

    def get_queryset(self):
        user = self.request.user
        qs = DigitalToken.objects.select_related(
            "customer", "hospital", "department", "doctor",
            "bank_branch", "bank_branch__bank", "bank_service", "service_counter",
            "queue_detail", "qr_ref",
        ).prefetch_related("history", "history__changed_by")

        if user.role == UserRole.CUSTOMER:
            return qs.filter(customer=user)
        if user.role == UserRole.HOSPITAL_ADMIN:
            if hasattr(user, "admin_profile") and user.admin_profile.hospital_id:
                return qs.filter(hospital_id=user.admin_profile.hospital_id)
            return qs.filter(category=TokenCategory.HOSPITAL)
        if user.role == UserRole.BANK_ADMIN:
            if hasattr(user, "admin_profile") and user.admin_profile.bank_id:
                return qs.filter(bank_branch__bank_id=user.admin_profile.bank_id)
            return qs.filter(category=TokenCategory.BANK)
        if user.role == UserRole.STAFF and hasattr(user, "staff_profile"):
            sp = user.staff_profile
            if sp.staff_type == "HOSPITAL" and sp.hospital_id:
                q = qs.filter(hospital_id=sp.hospital_id)
                if sp.department_id:
                    q = q.filter(department_id=sp.department_id)
                return q
            if sp.staff_type == "BANK" and sp.bank_branch_id:
                return qs.filter(bank_branch_id=sp.bank_branch_id)
        return qs

    @action(detail=False, methods=["get"], url_path="available-slots", permission_classes=[AllowAny])
    def available_slots(self, request):
        """Return configured time slots with live booked count & remaining capacity."""
        category = (request.query_params.get("category") or "").strip().upper()
        booking_date_str = request.query_params.get("booking_date") or str(timezone.localdate())
        try:
            booking_date = timezone.datetime.strptime(booking_date_str, "%Y-%m-%d").date()
        except Exception:
            return Response({"detail": "Invalid booking_date. Use YYYY-MM-DD."}, status=400)

        slot_labels = list(DEFAULT_SLOTS)
        capacity = 5
        counts_qs = DigitalToken.objects.filter(booking_date=booking_date).exclude(status=TokenStatus.CANCELLED)

        if category == TokenCategory.HOSPITAL:
            hospital_id = request.query_params.get("hospital")
            dept_id = request.query_params.get("department")
            doctor_id = request.query_params.get("doctor")
            counts_qs = counts_qs.filter(category=TokenCategory.HOSPITAL)
            if hospital_id:
                counts_qs = counts_qs.filter(hospital_id=hospital_id)
            if dept_id:
                counts_qs = counts_qs.filter(department_id=dept_id)
            slot_labels = _build_hospital_session_slots(30)
            if doctor_id:
                counts_qs = counts_qs.filter(doctor_id=doctor_id)
                av = DoctorAvailability.objects.filter(doctor_id=doctor_id).first()
                if av and av.max_tokens_per_slot:
                    capacity = av.max_tokens_per_slot
        elif category == TokenCategory.BANK:
            branch_id = request.query_params.get("bank_branch")
            service_id = request.query_params.get("bank_service")
            counts_qs = counts_qs.filter(category=TokenCategory.BANK)
            step = 30
            custom_slots = []
            if service_id:
                svc = BankService.objects.filter(id=service_id).first()
                if svc:
                    step = svc.slot_duration_minutes or 30
                    capacity = svc.max_tokens_per_slot or 5
                    if svc.available_time_slots:
                        custom_slots = [s.strip() for s in svc.available_time_slots.split(",") if s.strip()]
                counts_qs = counts_qs.filter(bank_service_id=service_id)
            if custom_slots:
                slot_labels = custom_slots
            elif branch_id:
                counts_qs = counts_qs.filter(bank_branch_id=branch_id)
                br = BankBranch.objects.filter(id=branch_id).first()
                if br:
                    slot_labels = _build_range_slots(br.opening_time, br.closing_time, step)
            if branch_id and custom_slots:
                counts_qs = counts_qs.filter(bank_branch_id=branch_id)
        else:
            return Response({"slots": []})

        from django.db.models import Count
        booked_map = dict(
            counts_qs.values_list("booking_time_slot").annotate(c=Count("id")).values_list("booking_time_slot", "c")
        )
        slots = []
        for label in slot_labels:
            booked = int(booked_map.get(label, 0))
            remaining = max(0, capacity - booked)
            slots.append({
                "label": label,
                "booked": booked,
                "capacity": capacity,
                "remaining": remaining,
                "is_full": booked >= capacity,
            })
        return Response({"date": str(booking_date), "category": category, "slots": slots})

    @action(detail=False, methods=["post"], url_path="book")
    def book(self, request):
        category = request.data.get("category")
        booking_date_str = request.data.get("booking_date") or str(timezone.localdate())
        booking_time_slot = request.data.get("booking_time_slot") or "09:30 AM - 10:00 AM"
        notes = request.data.get("notes", "")

        try:
            booking_date = timezone.datetime.strptime(booking_date_str, "%Y-%m-%d").date()
        except Exception:
            return Response({"detail": "Invalid booking_date. Use YYYY-MM-DD."}, status=400)

        try:
            if category == TokenCategory.HOSPITAL:
                hospital = Hospital.objects.select_related("state", "state__country", "city", "area").get(id=request.data.get("hospital"))
                if not hospital.is_active:
                    return Response({"detail": "This hospital is currently inactive and cannot accept new bookings."}, status=400)
                if hospital.state.country_id and not hospital.state.country.is_active:
                    return Response({"detail": "Bookings are disabled because this country is currently inactive."}, status=400)
                if not (hospital.state.is_active and hospital.city.is_active and hospital.area.is_active):
                    return Response({"detail": "Bookings are disabled because this hospital's location is currently inactive."}, status=400)
                department = HospitalDepartment.objects.get(id=request.data.get("department"), hospital=hospital)
                if not department.is_active:
                    return Response({"detail": "This department is currently inactive and cannot accept new bookings."}, status=400)
                doctor = None
                if request.data.get("doctor"):
                    doctor = Doctor.objects.get(id=request.data.get("doctor"), hospital=hospital, department=department)
                    if not doctor.is_available:
                        return Response({"detail": "The selected doctor is currently unavailable for bookings."}, status=400)
                slot_cap = _get_slot_capacity(TokenCategory.HOSPITAL, doctor=doctor)
                booked_in_slot = DigitalToken.objects.filter(
                    category=TokenCategory.HOSPITAL,
                    hospital=hospital,
                    department=department,
                    booking_date=booking_date,
                    booking_time_slot=booking_time_slot,
                ).exclude(status=TokenStatus.CANCELLED)
                if doctor is not None:
                    booked_in_slot = booked_in_slot.filter(doctor=doctor)
                if booked_in_slot.count() >= slot_cap:
                    return Response({"detail": f"Time slot {booking_time_slot} is fully booked ({slot_cap}/{slot_cap}). Please choose another slot."}, status=status.HTTP_409_CONFLICT)
                token = book_digital_token(
                    customer=request.user,
                    category=TokenCategory.HOSPITAL,
                    booking_date=booking_date,
                    booking_time_slot=booking_time_slot,
                    hospital=hospital,
                    department=department,
                    doctor=doctor,
                    notes=notes,
                )
            elif category == TokenCategory.BANK:
                branch = BankBranch.objects.select_related("bank", "state", "state__country", "city", "area").get(id=request.data.get("bank_branch"))
                if not branch.is_active or not branch.bank.is_active:
                    return Response({"detail": "This bank branch is currently inactive and cannot accept new bookings."}, status=400)
                if branch.state.country_id and not branch.state.country.is_active:
                    return Response({"detail": "Bookings are disabled because this country is currently inactive."}, status=400)
                if not (branch.state.is_active and branch.city.is_active and branch.area.is_active):
                    return Response({"detail": "Bookings are disabled because this branch's location is currently inactive."}, status=400)
                service = BankService.objects.get(id=request.data.get("bank_service"), bank=branch.bank)
                if service.branch_id and service.branch_id != branch.id:
                    return Response({"detail": "This banking service is not assigned to the selected branch."}, status=400)
                if not service.is_active:
                    return Response({"detail": "This banking service is currently inactive and cannot accept new bookings."}, status=400)
                slot_cap = _get_slot_capacity(TokenCategory.BANK, bank_service=service)
                booked_in_slot = DigitalToken.objects.filter(
                    category=TokenCategory.BANK,
                    bank_branch=branch,
                    bank_service=service,
                    booking_date=booking_date,
                    booking_time_slot=booking_time_slot,
                ).exclude(status=TokenStatus.CANCELLED)
                if booked_in_slot.count() >= slot_cap:
                    return Response({"detail": f"Time slot {booking_time_slot} is fully booked ({slot_cap}/{slot_cap}). Please choose another slot."}, status=status.HTTP_409_CONFLICT)
                counter = ServiceCounter.objects.filter(branch=branch, is_open=True).first()
                token = book_digital_token(
                    customer=request.user,
                    category=TokenCategory.BANK,
                    booking_date=booking_date,
                    booking_time_slot=booking_time_slot,
                    bank_branch=branch,
                    bank_service=service,
                    service_counter=counter,
                    notes=notes,
                )
            else:
                return Response({"detail": "Category must be HOSPITAL or BANK."}, status=400)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_409_CONFLICT)
        except Exception as exc:
            return Response({"detail": f"Invalid booking details: {exc}"}, status=400)

        token.refresh_from_db()
        return Response(
            {
                "success": True,
                "message": f"Digital token {token.token_number} booked successfully!",
                "token": DigitalTokenSerializer(token).data,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"], url_path="cancel", permission_classes=[IsAdminOnly])
    def cancel(self, request, pk=None):
        token = self.get_object()
        if token.status in (TokenStatus.COMPLETED, TokenStatus.CANCELLED):
            return Response({"detail": f"Cannot cancel a token that is already {token.status}."}, status=400)
        try:
            transition_token(token, TokenStatus.CANCELLED, request.user, request.data.get("remarks", "Cancelled by admin"))
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=400)
        token.refresh_from_db()
        return Response({"success": True, "token": DigitalTokenSerializer(token).data})

    @action(detail=True, methods=["post"], url_path="update-status", permission_classes=[IsAdminOnly])
    def update_status(self, request, pk=None):
        token = self.get_object()
        new_status = request.data.get("status", "").upper()
        if new_status not in TokenStatus.values:
            return Response({"detail": f"Invalid status. Allowed: {TokenStatus.values}"}, status=400)
        if token.status == new_status:
            return Response({"detail": f"Token {token.token_number} is already {new_status}."}, status=400)
        try:
            transition_token(token, new_status, request.user, request.data.get("remarks", ""))
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=400)
        token.refresh_from_db()
        return Response({"success": True, "token": DigitalTokenSerializer(token).data})

    @action(detail=False, methods=["post"], url_path="call-next", permission_classes=[IsAdminOnly])
    def call_next(self, request):
        category = (request.data.get("category") or "").strip().upper()
        sched = get_service_schedule_status(category=category or None)
        if sched["state"] in ("LUNCH_BREAK", "DINNER_BREAK", "SERVICE_CLOSED"):
            return Response(
                {"detail": f"Queue calling is paused during {sched['label']}. All waiting tokens remain safe."},
                status=400,
            )
        today = timezone.localdate()
        qs = self.get_queryset().filter(booking_date=today, status=TokenStatus.WAITING)
        if category in (TokenCategory.HOSPITAL, TokenCategory.BANK):
            qs = qs.filter(category=category)
        if request.data.get("hospital"):
            qs = qs.filter(hospital_id=request.data["hospital"])
        if request.data.get("bank_branch"):
            qs = qs.filter(bank_branch_id=request.data["bank_branch"])
        if request.data.get("queue_key"):
            qs = qs.filter(queue_key=request.data["queue_key"])
        next_tok = qs.order_by("created_at").first()
        if not next_tok:
            return Response({"detail": "No waiting tokens in the selected queue right now."}, status=404)
        transition_token(next_tok, TokenStatus.CALLED, request.user, "Called next token")
        next_tok.refresh_from_db()
        return Response({"success": True, "token": DigitalTokenSerializer(next_tok).data})

    @action(detail=True, methods=["post"], url_path="recall", permission_classes=[IsStaffOrAdmin])
    def recall(self, request, pk=None):
        """Announce / repeat voice announcement & TV alert (Hospital staff: HOSPITAL only; Bank staff: BANK only)."""
        token = self.get_object()
        if request.user.role == UserRole.STAFF and hasattr(request.user, "staff_profile"):
            staff_type = request.user.staff_profile.staff_type
            if staff_type == "HOSPITAL" and token.category != TokenCategory.HOSPITAL:
                return Response({"detail": "Hospital staff can only announce hospital tokens."}, status=403)
            if staff_type == "BANK" and token.category != TokenCategory.BANK:
                return Response({"detail": "Bank staff can only announce bank tokens."}, status=403)
        if token.status in (TokenStatus.COMPLETED, TokenStatus.CANCELLED):
            return Response(
                {"detail": f"Cannot announce a token that is already {token.status}."},
                status=400,
            )
        recall_token(token, request.user)
        return Response(
            {
                "success": True,
                "message": f"Recalled token {token.token_number} ({token.token_reference}).",
                "token": DigitalTokenSerializer(token).data,
            }
        )

    @action(detail=False, methods=["get"], url_path="tv-display", permission_classes=[AllowAny])
    def tv_display(self, request):
        """Public lobby TV feed returning current called/serving, previously called, and next waiting tokens."""
        today = timezone.localdate()
        qs = DigitalToken.objects.select_related(
            "customer", "hospital", "department", "doctor",
            "bank_branch", "bank_branch__bank", "bank_service", "service_counter",
        ).filter(booking_date=today)

        category = (request.query_params.get("category") or "").strip().upper()
        hospital_id = (request.query_params.get("hospital") or "").strip()
        department_id = (request.query_params.get("department") or "").strip()
        bank_branch_id = (request.query_params.get("bank_branch") or "").strip()
        if category in (TokenCategory.HOSPITAL, TokenCategory.BANK):
            qs = qs.filter(category=category)
        if hospital_id:
            qs = qs.filter(hospital_id=hospital_id)
        if department_id:
            qs = qs.filter(department_id=department_id)
        if bank_branch_id:
            qs = qs.filter(bank_branch_id=bank_branch_id)

        def _serialize_tv(t):
            return {
                "id": str(t.id),
                "token_number": t.token_number,
                "token_reference": t.token_reference,
                "category": t.category,
                "centre_name": (
                    t.hospital.name
                    if t.hospital_id
                    else f"{t.bank_branch.bank.name} — {t.bank_branch.name}"
                    if t.bank_branch_id
                    else ""
                ),
                "hospital_name": t.hospital.name if t.hospital_id else "",
                "bank_name": t.bank_branch.bank.name if t.bank_branch_id else "",
                "branch_name": t.bank_branch.name if t.bank_branch_id else "",
                "department_or_service": (
                    t.department.name
                    if t.department_id
                    else t.bank_service.name
                    if t.bank_service_id
                    else ""
                ),
                "counter_label": (
                    t.service_counter.name
                    if t.service_counter_id
                    else t.doctor.name
                    if t.doctor_id
                    else t.department.name
                    if t.department_id
                    else "Counter 1"
                ),
                "doctor_name": t.doctor.name if t.doctor_id else "",
                "status": t.status,
                "updated_at": t.updated_at.isoformat(),
            }

        called_now = list(
            qs.filter(status=TokenStatus.CALLED).order_by("-updated_at")[:6]
        )
        arrived_now = list(
            qs.filter(status=TokenStatus.ARRIVED).order_by("-updated_at")[:6]
        )
        serving_now = list(
            qs.filter(status=TokenStatus.SERVING).order_by("-updated_at")[:6]
        )
        waiting_next = list(
            qs.filter(status=TokenStatus.WAITING).order_by("created_at")[:12]
        )
        completed_list = list(
            qs.filter(status=TokenStatus.COMPLETED).order_by("-updated_at")[:8]
        )
        skipped_list = list(
            qs.filter(status=TokenStatus.SKIPPED).order_by("-updated_at")[:6]
        )
        no_show_list = list(
            qs.filter(status=TokenStatus.NO_SHOW).order_by("-updated_at")[:6]
        )
        cancelled_list = list(
            qs.filter(status=TokenStatus.CANCELLED).order_by("-updated_at")[:6]
        )
        previously_called = list(
            qs.filter(status__in=[TokenStatus.COMPLETED, TokenStatus.SKIPPED, TokenStatus.NO_SHOW, TokenStatus.CANCELLED]).order_by("-updated_at")[:8]
        )
        current_tok = called_now[0] if called_now else (arrived_now[0] if arrived_now else (serving_now[0] if serving_now else None))
        return Response(
            {
                "server_time": timezone.now().isoformat(),
                "schedule": get_service_schedule_status(category=category or None),
                "current": _serialize_tv(current_tok) if current_tok else None,
                "next_token": _serialize_tv(waiting_next[0]) if waiting_next else None,
                "now_calling": [_serialize_tv(t) for t in called_now],
                "arrived": [_serialize_tv(t) for t in arrived_now],
                "now_serving": [_serialize_tv(t) for t in serving_now],
                "active_calls": [_serialize_tv(t) for t in (called_now + arrived_now + serving_now)[:6]],
                "waiting": [_serialize_tv(t) for t in waiting_next],
                "completed": [_serialize_tv(t) for t in completed_list],
                "skipped": [_serialize_tv(t) for t in skipped_list],
                "no_shows": [_serialize_tv(t) for t in no_show_list],
                "cancelled": [_serialize_tv(t) for t in cancelled_list],
                "previous": [_serialize_tv(t) for t in previously_called],
            }
        )

    @action(detail=False, methods=["get"], url_path="schedule-status", permission_classes=[AllowAny])
    def schedule_status(self, request):
        """Return live Asia/Kolkata service schedule status (OPEN / LUNCH_BREAK / SERVICE_CLOSED)."""
        return Response(get_service_schedule_status(category=request.query_params.get("category")))

    @action(detail=True, methods=["post"], url_path="confirm-arrival", permission_classes=[IsStaffOrAdmin])
    def confirm_arrival(self, request, pk=None):
        """Staff confirms customer arrival, stopping the auto no-show/cancellation timer."""
        token = self.get_object()
        if token.status not in (TokenStatus.CALLED, TokenStatus.NO_SHOW, TokenStatus.WAITING):
            return Response(
                {"detail": f"Cannot confirm arrival for a token in status {token.status}."},
                status=400,
            )
        transition_token(token, TokenStatus.ARRIVED, request.user, "Customer arrival confirmed by staff; auto-cancellation stopped")
        token.refresh_from_db()
        return Response({"success": True, "message": f"Arrival confirmed for {token.token_number}.", "token": DigitalTokenSerializer(token).data})

    @action(detail=True, methods=["post"], url_path="requeue", permission_classes=[IsAdminOnly])
    def requeue(self, request, pk=None):
        """Re-queue a NO_SHOW or SKIPPED token back to WAITING."""
        token = self.get_object()
        if token.status not in (TokenStatus.NO_SHOW, TokenStatus.SKIPPED):
            return Response({"detail": "Only NO_SHOW or SKIPPED tokens can be re-queued."}, status=400)
        NoShowHistory.objects.filter(token=token, action_taken="PENDING").update(
            action_taken="REQUEUED", handled_by=request.user
        )
        transition_token(token, TokenStatus.WAITING, request.user, "Re-queued by staff")
        token.refresh_from_db()
        return Response({"success": True, "token": DigitalTokenSerializer(token).data})

    @action(detail=False, methods=["post"], url_path="check-no-shows", permission_classes=[IsStaffOrAdmin])
    def check_no_shows(self, request):
        res = process_queue_timers()
        cfg = QueueConfig.get_solo()
        return Response(
            {
                "success": True,
                "timeout_seconds": cfg.no_show_timeout_seconds,
                "grace_seconds": cfg.no_show_grace_seconds,
                "auto_cancel_enabled": cfg.auto_cancel_enabled,
                "marked_count": len(res["marked_no_show"]),
                "marked_tokens": res["marked_no_show"],
                "cancelled_count": len(res["auto_cancelled"]),
                "cancelled_tokens": res["auto_cancelled"],
            }
        )

    @action(detail=False, methods=["get", "patch"], url_path="queue-config", permission_classes=[IsStaffOrAdmin])
    def queue_config(self, request):
        cfg = QueueConfig.get_solo()
        if request.method == "PATCH":
            if "no_show_timeout_seconds" in request.data:
                try:
                    sec = int(request.data["no_show_timeout_seconds"])
                    if sec < 15 or sec > 3600:
                        raise ValueError("Arrival wait time must be between 15 and 3600 seconds.")
                    cfg.no_show_timeout_seconds = sec
                except Exception as exc:
                    return Response({"detail": str(exc)}, status=400)
            if "no_show_grace_seconds" in request.data:
                try:
                    gsec = int(request.data["no_show_grace_seconds"])
                    if gsec < 15 or gsec > 3600:
                        raise ValueError("Grace period must be between 15 and 3600 seconds.")
                    cfg.no_show_grace_seconds = gsec
                except Exception as exc:
                    return Response({"detail": str(exc)}, status=400)
            if "auto_cancel_enabled" in request.data:
                cfg.auto_cancel_enabled = bool(request.data["auto_cancel_enabled"])
            if "sms_enabled" in request.data:
                cfg.sms_enabled = bool(request.data["sms_enabled"])
            for tf in ("lunch_start_time", "lunch_end_time", "closing_time"):
                if tf in request.data and request.data[tf]:
                    setattr(cfg, tf, str(request.data[tf])[:5])
            if "tv_announcements_paused" in request.data:
                cfg.tv_announcements_paused = bool(request.data["tv_announcements_paused"])
            cfg.save()
        return Response(
            {
                "no_show_timeout_seconds": cfg.no_show_timeout_seconds,
                "no_show_grace_seconds": cfg.no_show_grace_seconds,
                "auto_cancel_enabled": cfg.auto_cancel_enabled,
                "sms_enabled": cfg.sms_enabled,
                "lunch_start_time": cfg.lunch_start_time,
                "lunch_end_time": cfg.lunch_end_time,
                "closing_time": cfg.closing_time,
                "tv_announcements_paused": cfg.tv_announcements_paused,
            }
        )

    @action(detail=False, methods=["post"], url_path="toggle-tv-announcements", permission_classes=[IsStaffOrAdmin])
    def toggle_tv_announcements(self, request):
        from tokens_app.services import broadcast_queue_update
        cfg = QueueConfig.get_solo()
        paused = bool(request.data.get("paused", not cfg.tv_announcements_paused))
        cfg.tv_announcements_paused = paused
        cfg.save(update_fields=["tv_announcements_paused", "updated_at"])
        broadcast_queue_update("global", "tv_pause_changed", extra={"tv_announcements_paused": paused})
        return Response({"success": True, "tv_announcements_paused": paused})

    @action(detail=False, methods=["get"], url_path="sms-logs", permission_classes=[IsStaffOrAdmin])
    def sms_logs(self, request):
        logs = SMSNotification.objects.select_related("token", "user").order_by("-created_at")[:50]
        return Response([
            {
                "id": str(l.id),
                "token_number": l.token.token_number if l.token_id else "",
                "token_reference": l.token.token_reference if l.token_id else "",
                "customer_name": l.user.full_name,
                "phone": l.phone,
                "event_type": l.event_type,
                "message": l.message,
                "provider": l.provider,
                "status": l.status,
                "error_message": l.error_message,
                "created_at": l.created_at.isoformat(),
            }
            for l in logs
        ])

    @action(detail=False, methods=["get"], url_path="ai-insights", permission_classes=[IsStaffOrAdmin])
    def ai_insights(self, request):
        """AI-assisted waiting-time prediction and busy department/service analytics."""
        today = timezone.localdate()
        toks = DigitalToken.objects.select_related(
            "hospital", "department", "bank_branch", "bank_branch__bank", "bank_service"
        )
        # Compute average actual service duration from completed tokens
        durations = []
        for t in toks.filter(
            status=TokenStatus.COMPLETED,
            serving_started_at__isnull=False,
            completed_at__isnull=False,
        ):
            diff_min = (t.completed_at - t.serving_started_at).total_seconds() / 60.0
            if 0.5 <= diff_min <= 120:
                durations.append(diff_min)
        avg_service_min = round(sum(durations) / len(durations), 1) if durations else 10.0

        # Group busy queues (departments / banking services)
        buckets = {}
        for t in toks.filter(booking_date=today):
            label = (
                f"{t.hospital.name} — {t.department.name}"
                if t.hospital_id and t.department_id
                else f"{t.bank_branch.bank.name} — {t.bank_service.name}"
                if t.bank_branch_id and t.bank_service_id
                else "General"
            )
            b = buckets.setdefault(label, {"queue": label, "category": t.category, "waiting": 0, "completed": 0, "no_show": 0})
            if t.status == TokenStatus.WAITING:
                b["waiting"] += 1
            elif t.status == TokenStatus.COMPLETED:
                b["completed"] += 1
            elif t.status == TokenStatus.NO_SHOW:
                b["no_show"] += 1

        busy_queues = sorted(
            [
                {
                    **b,
                    "predicted_wait_minutes": round(b["waiting"] * avg_service_min, 1),
                    "load_level": "HIGH" if b["waiting"] >= 5 else "MODERATE" if b["waiting"] >= 2 else "LOW",
                }
                for b in buckets.values()
            ],
            key=lambda x: (x["waiting"], x["completed"]),
            reverse=True,
        )[:10]

        sms_counts = {
            "total": SMSNotification.objects.count(),
            "sent": SMSNotification.objects.filter(status="SENT").count(),
            "logged": SMSNotification.objects.filter(status="LOGGED").count(),
            "failed": SMSNotification.objects.filter(status="FAILED").count(),
        }
        return Response(
            {
                "avg_service_minutes": avg_service_min,
                "samples_analyzed": len(durations),
                "busy_queues": busy_queues,
                "no_show_total": NoShowHistory.objects.count(),
                "sms_summary": sms_counts,
                "note": "AI insights are advisory only and never auto-complete or override staff decisions.",
            }
        )

    @action(detail=False, methods=["post"], url_path="verify-qr", permission_classes=[IsStaffOrAdmin])
    def verify_qr(self, request):
        raw = (request.data.get("qr_data") or "").strip()
        category = (request.data.get("category") or "").strip().upper()
        hospital_id = (request.data.get("hospital") or "").strip()
        bank_branch_id = (request.data.get("bank_branch") or "").strip()
        if not raw:
            return Response(
                {"valid": False, "status_label": "Invalid Input", "message": "Please enter a token number (e.g. H001, B001) or QR reference."},
                status=400,
            )

        ref_code = raw.split("|")[0].strip()
        base_qs = self.get_queryset()
        if category in (TokenCategory.HOSPITAL, TokenCategory.BANK):
            base_qs = base_qs.filter(category=category)
        if hospital_id:
            base_qs = base_qs.filter(hospital_id=hospital_id)
        if bank_branch_id:
            base_qs = base_qs.filter(bank_branch_id=bank_branch_id)

        # 1. Exact QR reference match (unique across the entire database)
        tok = base_qs.filter(token_reference__iexact=ref_code).first()
        matched_by = "qr_reference"

        if not tok:
            # If user entered a QR reference prefix that doesn't exist, report Invalid QR Reference
            if ref_code.upper().startswith("SQ-"):
                return Response(
                    {
                        "valid": False,
                        "status_label": "Invalid QR Reference",
                        "message": f"Invalid QR Reference: No matching booking found for '{ref_code}'.",
                    },
                    status=404,
                )

            # 2. Match by displayed token number (e.g., H001, B001)
            matches = list(base_qs.filter(token_number__iexact=ref_code).order_by("-created_at"))
            if not matches:
                return Response(
                    {
                        "valid": False,
                        "status_label": "Token Not Found",
                        "message": f"Token Not Found: No booking found for '{ref_code}'.",
                    },
                    status=404,
                )

            # Prioritize active tokens when multiple queues share the same display number
            active_matches = [
                m for m in matches if m.status in (TokenStatus.SERVING, TokenStatus.CALLED, TokenStatus.WAITING)
            ]
            candidates = active_matches if active_matches else matches
            tok = candidates[0]
            matched_by = "token_number"

            if len(matches) > 1:
                serialized_all = DigitalTokenSerializer(matches, many=True).data
            else:
                serialized_all = None
        else:
            serialized_all = None

        qr = QRTokenReference.objects.filter(token=tok).first()
        if not qr:
            from tokens_app.services import generate_qr_base64, make_qr_hash
            qr_hash = make_qr_hash(tok.token_reference)
            qr = QRTokenReference.objects.create(
                token=tok,
                qr_code_hash=qr_hash,
                qr_image_base64=generate_qr_base64(f"{tok.token_reference}|{qr_hash[:16]}"),
            )

        status_label = "Valid Token"
        valid = True
        if tok.status == TokenStatus.COMPLETED:
            status_label = "Token Already Completed"
            valid = False
            message = f"Token Already Completed: {tok.token_number} ({tok.token_reference}) was completed."
        elif tok.status == TokenStatus.SKIPPED:
            status_label = "Token Skipped"
            valid = False
            message = f"Token Skipped: {tok.token_number} ({tok.token_reference}) was marked skipped."
        elif tok.status == TokenStatus.NO_SHOW:
            status_label = "Token Marked No Show"
            valid = False
            message = f"Token Marked No Show: {tok.token_number} ({tok.token_reference}). Staff can recall or re-queue."
        elif tok.status == TokenStatus.CANCELLED:
            status_label = "Token Cancelled"
            valid = False
            message = f"Invalid QR Reference: Token {tok.token_number} has been CANCELLED."
        else:
            already = qr.is_verified
            if matched_by == "qr_reference" and not already:
                qr.is_verified = True
                qr.verified_at = timezone.now()
                qr.verified_by = request.user
                qr.save(update_fields=["is_verified", "verified_at", "verified_by"])
            message = (
                f"Valid Token: {tok.token_number} ({tok.token_reference}) — already scanned at {qr.verified_at.strftime('%H:%M')}."
                if already and qr.verified_at
                else f"Valid Token: {tok.token_number} ({tok.token_reference}) verified successfully!"
            )

        payload = {
            "valid": valid,
            "status_label": status_label,
            "matched_by": matched_by,
            "message": message,
            "token": DigitalTokenSerializer(tok).data,
        }
        if serialized_all:
            payload["multiple_matches"] = serialized_all
            payload["message"] += f" ({len(serialized_all)} bookings share '{ref_code}' across queues; verify by QR reference for an exact match.)"
        return Response(payload)


class AnalyticsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        today = timezone.localdate()
        toks = DigitalToken.objects.all()
        if user.role == UserRole.CUSTOMER:
            toks = toks.filter(customer=user)
        elif user.role == UserRole.HOSPITAL_ADMIN:
            if hasattr(user, "admin_profile") and user.admin_profile.hospital_id:
                toks = toks.filter(hospital_id=user.admin_profile.hospital_id)
            else:
                toks = toks.filter(category=TokenCategory.HOSPITAL)
        elif user.role == UserRole.BANK_ADMIN:
            if hasattr(user, "admin_profile") and user.admin_profile.bank_id:
                toks = toks.filter(bank_branch__bank_id=user.admin_profile.bank_id)
            else:
                toks = toks.filter(category=TokenCategory.BANK)

        return Response(
            {
                "total_customers": User.objects.filter(role=UserRole.CUSTOMER).count(),
                "total_hospitals": Hospital.objects.count(),
                "total_banks": Bank.objects.count(),
                "total_branches": BankBranch.objects.count(),
                "total_staff": User.objects.filter(role=UserRole.STAFF).count(),
                "total_tokens": toks.count(),
                "today_tokens": toks.filter(booking_date=today).count(),
                "waiting_tokens": toks.filter(status=TokenStatus.WAITING).count(),
                "called_tokens": toks.filter(status=TokenStatus.CALLED).count(),
                "serving_tokens": toks.filter(status=TokenStatus.SERVING).count(),
                "completed_tokens": toks.filter(status=TokenStatus.COMPLETED).count(),
                "cancelled_tokens": toks.filter(status=TokenStatus.CANCELLED).count(),
                "skipped_tokens": toks.filter(status=TokenStatus.SKIPPED).count(),
                "hospital_tokens": toks.filter(category=TokenCategory.HOSPITAL).count(),
                "bank_tokens": toks.filter(category=TokenCategory.BANK).count(),
            }
        )
