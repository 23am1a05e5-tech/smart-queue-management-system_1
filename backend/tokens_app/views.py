from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User, UserRole
from accounts.permissions import IsStaffOrAdmin
from banks.models import Bank, BankBranch, BankService, ServiceCounter
from hospitals.models import Doctor, Hospital, HospitalDepartment
from tokens_app.models import DigitalToken, NoShowHistory, QRTokenReference, QueueConfig, SMSNotification, TokenCategory, TokenStatus
from tokens_app.serializers import DigitalTokenSerializer
from tokens_app.services import (
    book_digital_token,
    get_service_schedule_status,
    process_queue_timers,
    recall_token,
    transition_token,
)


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
                hospital = Hospital.objects.get(id=request.data.get("hospital"))
                department = HospitalDepartment.objects.get(id=request.data.get("department"), hospital=hospital)
                doctor = None
                if request.data.get("doctor"):
                    doctor = Doctor.objects.get(id=request.data.get("doctor"), department=department)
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
                branch = BankBranch.objects.select_related("bank").get(id=request.data.get("bank_branch"))
                service = BankService.objects.get(id=request.data.get("bank_service"), bank=branch.bank)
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

    @action(detail=True, methods=["post"], url_path="cancel")
    def cancel(self, request, pk=None):
        token = self.get_object()
        if request.user.role == UserRole.CUSTOMER and token.customer_id != request.user.id:
            return Response({"detail": "You can only cancel your own tokens."}, status=403)
        if token.status in (TokenStatus.COMPLETED, TokenStatus.CANCELLED):
            return Response({"detail": f"Cannot cancel a token that is already {token.status}."}, status=400)
        transition_token(token, TokenStatus.CANCELLED, request.user, "Cancelled by user")
        return Response({"success": True, "token": DigitalTokenSerializer(token).data})

    @action(detail=True, methods=["post"], url_path="update-status", permission_classes=[IsStaffOrAdmin])
    def update_status(self, request, pk=None):
        token = self.get_object()
        new_status = request.data.get("status", "").upper()
        if new_status not in TokenStatus.values:
            return Response({"detail": f"Invalid status. Allowed: {TokenStatus.values}"}, status=400)
        transition_token(token, new_status, request.user, request.data.get("remarks", ""))
        token.refresh_from_db()
        return Response({"success": True, "token": DigitalTokenSerializer(token).data})

    @action(detail=False, methods=["post"], url_path="call-next", permission_classes=[IsStaffOrAdmin])
    def call_next(self, request):
        today = timezone.localdate()
        qs = self.get_queryset().filter(booking_date=today, status=TokenStatus.WAITING)
        category = (request.data.get("category") or "").strip().upper()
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
        """Repeat voice announcement & TV alert for an already-called or serving token."""
        token = self.get_object()
        if token.status in (TokenStatus.COMPLETED, TokenStatus.CANCELLED):
            return Response(
                {"detail": f"Cannot recall a token that is already {token.status}."},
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
                "customer_name": t.customer.full_name if t.customer_id else "",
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
                "schedule": get_service_schedule_status(),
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
        return Response(get_service_schedule_status())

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

    @action(detail=True, methods=["post"], url_path="requeue", permission_classes=[IsStaffOrAdmin])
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
            cfg.save()
        return Response(
            {
                "no_show_timeout_seconds": cfg.no_show_timeout_seconds,
                "no_show_grace_seconds": cfg.no_show_grace_seconds,
                "auto_cancel_enabled": cfg.auto_cancel_enabled,
                "sms_enabled": cfg.sms_enabled,
            }
        )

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
