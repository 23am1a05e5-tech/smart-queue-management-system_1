import base64
import hashlib
import hmac
import io
import threading
import uuid
import qrcode
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.conf import settings
from django.db import transaction
from django.utils import timezone
from notifications.models import notify
from notifications.sms import send_token_sms
from tokens_app.models import (
    DailyTokenCounter,
    DigitalToken,
    NoShowHistory,
    QRTokenReference,
    QueueConfig,
    QueueDetails,
    TokenCategory,
    TokenHistory,
    TokenStatus,
)

_sqlite_lock = threading.RLock()


def make_qr_hash(token_reference: str) -> str:
    return hmac.new(
        settings.QR_SIGNING_SECRET.encode("utf-8"),
        token_reference.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def generate_qr_base64(payload: str) -> str:
    qr = qrcode.QRCode(version=1, box_size=8, border=2)
    qr.add_data(payload)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#0f172a", back_color="white")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    encoded = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{encoded}"


def broadcast_queue_update(
    queue_key: str,
    event_type: str = "queue_updated",
    token_id: str = "",
    extra: dict | None = None,
):
    try:
        channel_layer = get_channel_layer()
        if channel_layer:
            payload = {
                "type": "queue.event",
                "event": event_type,
                "queue_key": queue_key,
                "token_id": str(token_id),
            }
            if extra:
                payload.update(extra)
            async_to_sync(channel_layer.group_send)("global_queue", payload)
    except Exception:
        pass


def build_call_payload(token: DigitalToken) -> dict:
    centre_name = (
        token.hospital.name
        if token.hospital_id
        else f"{token.bank_branch.bank.name} - {token.bank_branch.name}"
        if token.bank_branch_id
        else ""
    )
    dept_or_service = (
        token.department.name
        if token.department_id
        else token.bank_service.name
        if token.bank_service_id
        else ""
    )
    counter_label = (
        token.service_counter.name
        if token.service_counter_id
        else f"{token.doctor.name}"
        if token.doctor_id
        else token.department.name
        if token.department_id
        else "Counter 1"
    )
    return {
        "event_id": str(uuid.uuid4()),
        "token_number": token.token_number,
        "token_reference": token.token_reference,
        "category": token.category,
        "centre_name": centre_name,
        "hospital_id": str(token.hospital_id) if token.hospital_id else "",
        "department_id": str(token.department_id) if token.department_id else "",
        "bank_branch_id": str(token.bank_branch_id) if token.bank_branch_id else "",
        "department_or_service": dept_or_service,
        "counter_label": counter_label,
        "doctor_name": token.doctor.name if token.doctor_id else "",
        "status": token.status,
    }


def _compute_avg_service_minutes(queue_key: str, tok: DigitalToken) -> int:
    """Use actual average duration from completed tokens (min 3 samples), else configured default."""
    default_min = 10
    if tok.category == TokenCategory.HOSPITAL and tok.department:
        default_min = tok.department.avg_consultation_minutes or 10
    elif tok.category == TokenCategory.BANK and tok.bank_service:
        default_min = tok.bank_service.avg_service_minutes or 8

    completed = list(
        DigitalToken.objects.filter(
            queue_key=queue_key,
            status=TokenStatus.COMPLETED,
            serving_started_at__isnull=False,
            completed_at__isnull=False,
        )
        .order_by("-completed_at")
        .values_list("serving_started_at", "completed_at")[:20]
    )
    durations = []
    for started, finished in completed:
        mins = (finished - started).total_seconds() / 60.0
        if 1 <= mins <= 120:
            durations.append(mins)
    if len(durations) >= 3:
        return max(1, round(sum(durations) / len(durations)))
    return default_min


def recalculate_queue(queue_key: str, booking_date):
    """Recalculate queue_position, people_ahead, estimated_wait_minutes, and current_serving_token."""
    serving_tok = (
        DigitalToken.objects.filter(
            queue_key=queue_key,
            booking_date=booking_date,
            status__in=[TokenStatus.SERVING, TokenStatus.CALLED],
        )
        .order_by("updated_at")
        .first()
    )
    current_serving = serving_tok.token_number if serving_tok else ""

    waiting = list(
        DigitalToken.objects.filter(
            queue_key=queue_key, booking_date=booking_date, status=TokenStatus.WAITING
        )
        .select_related("department", "bank_service")
        .order_by("created_at")
    )

    for idx, tok in enumerate(waiting):
        avg_min = _compute_avg_service_minutes(queue_key, tok)
        people_ahead = idx
        est_wait = people_ahead * avg_min if people_ahead > 0 else (avg_min if serving_tok else 0)
        QueueDetails.objects.update_or_create(
            token=tok,
            defaults={
                "queue_position": idx + 1,
                "people_ahead": people_ahead,
                "estimated_wait_minutes": est_wait,
                "current_serving_token": current_serving,
            },
        )
        # Send deduplicated APPROACHING SMS when a waiting token is next/approaching its turn
        if serving_tok and people_ahead == 1:
            _maybe_send_sms(
                tok,
                "APPROACHING",
                f"Reminder: Your token {tok.token_number} is approaching its turn (~{est_wait} min wait). Currently serving: {current_serving}.",
            )

    # Keep serving/called tokens updated too
    for tok in DigitalToken.objects.filter(
        queue_key=queue_key,
        booking_date=booking_date,
        status__in=[TokenStatus.SERVING, TokenStatus.CALLED],
    ):
        QueueDetails.objects.update_or_create(
            token=tok,
            defaults={
                "queue_position": 0,
                "people_ahead": 0,
                "estimated_wait_minutes": 0,
                "current_serving_token": tok.token_number,
            },
        )


def book_digital_token(
    customer,
    category,
    booking_date,
    booking_time_slot,
    hospital=None,
    department=None,
    doctor=None,
    bank_branch=None,
    bank_service=None,
    service_counter=None,
    notes="",
):
    if category == TokenCategory.HOSPITAL:
        prefix = "H"
        queue_key = f"H:{hospital.id}:{department.id}:{doctor.id if doctor else 'any'}"
    else:
        prefix = "B"
        queue_key = f"B:{bank_branch.id}:{bank_service.id}"

    # Prevent duplicate active booking in the same queue on the same day
    duplicate = DigitalToken.objects.filter(
        customer=customer,
        queue_key=queue_key,
        booking_date=booking_date,
        status__in=[TokenStatus.WAITING, TokenStatus.CALLED, TokenStatus.SERVING],
    ).first()
    if duplicate:
        raise ValueError(
            f"You already have an active token ({duplicate.token_number}) in this queue for {booking_date}."
        )

    with _sqlite_lock:
        with transaction.atomic():
            counter, _ = DailyTokenCounter.objects.select_for_update().get_or_create(
                queue_key=queue_key,
                booking_date=booking_date,
                defaults={"last_number": 0},
            )
            counter.last_number += 1
            counter.save(update_fields=["last_number"])
            token_number = f"{prefix}{counter.last_number:03d}"
            token_ref = f"SQ-{prefix}-{uuid.uuid4().hex[:10].upper()}"

            token = DigitalToken.objects.create(
                token_number=token_number,
                token_reference=token_ref,
                category=category,
                customer=customer,
                hospital=hospital,
                department=department,
                doctor=doctor,
                bank_branch=bank_branch,
                bank_service=bank_service,
                service_counter=service_counter,
                queue_key=queue_key,
                booking_date=booking_date,
                booking_time_slot=booking_time_slot,
                status=TokenStatus.WAITING,
                notes=notes,
            )

            qr_hash = make_qr_hash(token_ref)
            qr_payload = f"{token_ref}|{qr_hash[:16]}"
            QRTokenReference.objects.create(
                token=token,
                qr_code_hash=qr_hash,
                qr_image_base64=generate_qr_base64(qr_payload),
            )
            TokenHistory.objects.create(
                token=token,
                previous_status="",
                new_status=TokenStatus.WAITING,
                changed_by=customer,
                remarks="Token booked online",
            )
            recalculate_queue(queue_key, booking_date)

    place_name = hospital.name if hospital else bank_branch.bank.name
    notify(
        customer,
        f"Token {token_number} Booked!",
        f"Your digital token {token_number} at {place_name} on {booking_date} ({booking_time_slot}) is confirmed.",
    )
    _maybe_send_sms(
        token,
        "BOOKED",
        f"Your digital token {token_number} at {place_name} on {booking_date} ({booking_time_slot}) is confirmed.",
    )
    broadcast_queue_update(queue_key, "token_booked", token.id)
    return token


def _maybe_send_sms(token: DigitalToken, event_type: str, message: str, allow_repeat: bool = False):
    """Respect QueueConfig.sms_enabled and prevent duplicate SMS for lifecycle transitions."""
    cfg = QueueConfig.get_solo()
    if not cfg.sms_enabled:
        return None
    from tokens_app.models import SMSNotification
    if not allow_repeat and SMSNotification.objects.filter(token=token, event_type=event_type).exists():
        return None
    try:
        return send_token_sms(token, event_type, message)
    except Exception:
        return None


ALLOWED_TRANSITIONS = {
    TokenStatus.WAITING: {TokenStatus.CALLED, TokenStatus.SERVING, TokenStatus.CANCELLED, TokenStatus.SKIPPED, TokenStatus.NO_SHOW},
    TokenStatus.CALLED: {TokenStatus.ARRIVED, TokenStatus.SERVING, TokenStatus.NO_SHOW, TokenStatus.SKIPPED, TokenStatus.CANCELLED, TokenStatus.WAITING},
    TokenStatus.ARRIVED: {TokenStatus.SERVING, TokenStatus.CALLED, TokenStatus.SKIPPED, TokenStatus.CANCELLED},
    TokenStatus.SERVING: {TokenStatus.COMPLETED, TokenStatus.SKIPPED, TokenStatus.CANCELLED},
    TokenStatus.NO_SHOW: {TokenStatus.CALLED, TokenStatus.ARRIVED, TokenStatus.WAITING, TokenStatus.CANCELLED},
    TokenStatus.SKIPPED: {TokenStatus.CALLED, TokenStatus.WAITING, TokenStatus.CANCELLED},
    TokenStatus.COMPLETED: set(),
    TokenStatus.CANCELLED: set(),
}


def transition_token(token: DigitalToken, new_status: str, actor, remarks="", auto_detected=False):
    old_status = token.status
    if old_status == new_status:
        return token
    allowed = ALLOWED_TRANSITIONS.get(old_status)
    if allowed is not None and new_status not in allowed:
        raise ValueError(f"Invalid status transition from {old_status} to {new_status}.")
    now = timezone.now()
    token.status = new_status
    update_fields = ["status", "updated_at"]
    if new_status == TokenStatus.CALLED:
        token.called_at = now
        update_fields.append("called_at")
    elif new_status == TokenStatus.ARRIVED:
        token.arrived_at = now
        update_fields.append("arrived_at")
    elif new_status == TokenStatus.NO_SHOW:
        token.no_show_at = now
        update_fields.append("no_show_at")
    elif new_status == TokenStatus.CANCELLED:
        token.cancelled_at = now
        update_fields.append("cancelled_at")
    elif new_status == TokenStatus.SERVING:
        token.serving_started_at = now
        update_fields.append("serving_started_at")
    elif new_status == TokenStatus.COMPLETED:
        token.completed_at = now
        update_fields.append("completed_at")
    token.save(update_fields=update_fields)

    TokenHistory.objects.create(
        token=token,
        previous_status=old_status,
        new_status=new_status,
        changed_by=actor,
        remarks=remarks or f"Status updated from {old_status} to {new_status}",
    )

    counter_label = build_call_payload(token)["counter_label"]
    if new_status == TokenStatus.NO_SHOW:
        NoShowHistory.objects.create(
            token=token,
            auto_detected=auto_detected,
            reason=remarks or "Customer did not arrive after being called.",
            handled_by=actor,
        )
    elif new_status == TokenStatus.ARRIVED:
        NoShowHistory.objects.filter(token=token, action_taken="PENDING").update(
            action_taken="ARRIVED", handled_by=actor
        )
    elif new_status == TokenStatus.CANCELLED and auto_detected:
        NoShowHistory.objects.filter(token=token, action_taken="PENDING").update(
            action_taken="AUTO_CANCELLED", handled_by=actor
        )

    recalculate_queue(token.queue_key, token.booking_date)

    msg_map = {
        TokenStatus.CALLED: f"Your token {token.token_number} has been CALLED at {counter_label}. Please proceed now.",
        TokenStatus.ARRIVED: f"Arrival confirmed for token {token.token_number}. Please wait for your service at {counter_label}.",
        TokenStatus.SERVING: f"Your token {token.token_number} is now BEING SERVED at {counter_label}.",
        TokenStatus.COMPLETED: f"Your token {token.token_number} has been COMPLETED. Thank you for visiting!",
        TokenStatus.SKIPPED: f"Your token {token.token_number} was SKIPPED. Please contact the desk.",
        TokenStatus.NO_SHOW: f"Your token {token.token_number} has been called at {counter_label}. Please contact the staff within the grace period to avoid cancellation.",
        TokenStatus.CANCELLED: f"Your token {token.token_number} has been CANCELLED due to no response after calling. You may book a new token anytime.",
        TokenStatus.WAITING: f"Your token {token.token_number} was moved back to WAITING.",
    }
    notify(token.customer, f"Token {token.token_number}: {new_status}", msg_map.get(new_status, f"Status changed to {new_status}."))

    # Trigger deduplicated SMS for key lifecycle events
    if new_status in (TokenStatus.CALLED, TokenStatus.SERVING, TokenStatus.NO_SHOW, TokenStatus.CANCELLED, TokenStatus.COMPLETED):
        _maybe_send_sms(token, new_status, msg_map[new_status])

    if new_status == TokenStatus.CALLED:
        event_type = "token_called"
    elif new_status == TokenStatus.SERVING:
        event_type = "token_serving"
    elif new_status == TokenStatus.COMPLETED:
        event_type = "token_completed"
    elif new_status == TokenStatus.CANCELLED:
        event_type = "token_cancelled"
    else:
        event_type = "status_changed"
    broadcast_queue_update(
        queue_key=token.queue_key,
        event_type=event_type,
        token_id=token.id,
        extra=build_call_payload(token),
    )
    return token


def recall_token(token: DigitalToken, actor):
    """Announce / repeat token announcement for its current status without altering status."""
    if token.status not in (TokenStatus.COMPLETED, TokenStatus.CANCELLED):
        token.called_at = timezone.now()
        token.save(update_fields=["called_at", "updated_at"])
    TokenHistory.objects.create(
        token=token,
        previous_status=token.status,
        new_status=token.status,
        changed_by=actor,
        remarks=f"Live TV announcement triggered for status {token.status}",
    )
    payload = build_call_payload(token)
    counter_label = payload["counter_label"]
    if token.status == TokenStatus.CALLED:
        _maybe_send_sms(
            token,
            "RECALLED",
            f"Reminder: Token {token.token_number} has been recalled at {counter_label}. Please proceed immediately.",
            allow_repeat=True,
        )
    broadcast_queue_update(
        queue_key=token.queue_key,
        event_type="token_recalled",
        token_id=token.id,
        extra=payload,
    )
    return token


def process_queue_timers():
    """
    Two-stage reliable server-side timer processor:
      1) CALLED past no_show_timeout_seconds -> NO_SHOW (+ SMS + NoShowHistory)
      2) NO_SHOW past no_show_grace_seconds (when auto_cancel_enabled) -> CANCELLED (+ final SMS)
    Respects separate Hospital (9:30 PM close + 7:30-8:30 PM dinner) and Bank (6:00 PM close) schedules.
    """
    hosp_sched = get_service_schedule_status(category=TokenCategory.HOSPITAL)
    bank_sched = get_service_schedule_status(category=TokenCategory.BANK)
    hosp_paused = hosp_sched["state"] in ("LUNCH_BREAK", "DINNER_BREAK", "SERVICE_CLOSED")
    bank_paused = bank_sched["state"] in ("LUNCH_BREAK", "SERVICE_CLOSED")
    if hosp_paused and bank_paused:
        return {"marked_no_show": [], "auto_cancelled": [], "paused": "BOTH"}
    active_categories = []
    if not hosp_paused:
        active_categories.append(TokenCategory.HOSPITAL)
    if not bank_paused:
        active_categories.append(TokenCategory.BANK)

    cfg = QueueConfig.get_solo()
    now = timezone.now()
    select_rel = (
        "customer", "hospital", "department", "doctor",
        "bank_branch", "bank_branch__bank", "bank_service", "service_counter",
    )

    marked_no_show = []
    no_show_cutoff = now - timezone.timedelta(seconds=cfg.no_show_timeout_seconds)
    expired_calls = list(
        DigitalToken.objects.filter(
            category__in=active_categories,
            status=TokenStatus.CALLED,
            called_at__isnull=False,
            called_at__lt=no_show_cutoff,
        ).select_related(*select_rel)
    )
    for tok in expired_calls:
        transition_token(
            tok,
            TokenStatus.NO_SHOW,
            actor=None,
            remarks=f"Auto-marked NO_SHOW after {cfg.no_show_timeout_seconds}s without arrival",
            auto_detected=True,
        )
        marked_no_show.append(tok.token_number)

    auto_cancelled = []
    if cfg.auto_cancel_enabled:
        cancel_cutoff = now - timezone.timedelta(seconds=cfg.no_show_grace_seconds)
        expired_no_shows = list(
            DigitalToken.objects.filter(
                status=TokenStatus.NO_SHOW,
                no_show_at__isnull=False,
                no_show_at__lt=cancel_cutoff,
            ).select_related(*select_rel)
        )
        for tok in expired_no_shows:
            transition_token(
                tok,
                TokenStatus.CANCELLED,
                actor=None,
                remarks=f"Auto-CANCELLED after {cfg.no_show_grace_seconds}s grace period with no response",
                auto_detected=True,
            )
            auto_cancelled.append(tok.token_number)

    return {"marked_no_show": marked_no_show, "auto_cancelled": auto_cancelled}


def _parse_hhmm_minutes(val: str, fallback: int) -> int:
    try:
        h, m = str(val or "").split(":")[:2]
        return int(h) * 60 + int(m)
    except Exception:
        return fallback


def get_service_schedule_status(now_dt=None, category=None) -> dict:
    """
    Evaluate real-time service schedule using Asia/Kolkata server time.
    Maintains separate closing schedules:
      - HOSPITAL: Lunch 12:30-13:30, Dinner 19:30-20:30, Closing 21:30 (9:30 PM)
      - BANK:     Lunch 12:30-13:30, Closing 18:00 (6:00 PM)
    """
    from zoneinfo import ZoneInfo

    cfg = QueueConfig.get_solo()
    cat = (category or "").strip().upper()
    is_bank = cat == TokenCategory.BANK
    ls_min = _parse_hhmm_minutes(cfg.lunch_start_time, 12 * 60 + 30)
    le_min = _parse_hhmm_minutes(cfg.lunch_end_time, 13 * 60 + 30)
    ds_min = 19 * 60 + 30  # 7:30 PM IST (Hospital only)
    de_min = 20 * 60 + 30  # 8:30 PM IST (Hospital only)
    bank_cl_min = _parse_hhmm_minutes(getattr(cfg, "bank_closing_time", "18:00"), 18 * 60)
    hosp_cl_min = _parse_hhmm_minutes(cfg.closing_time, 21 * 60 + 30)

    ist = ZoneInfo("Asia/Kolkata")
    now_ist = (now_dt or timezone.now()).astimezone(ist)
    minutes = now_ist.hour * 60 + now_ist.minute

    if minutes < 8 * 60:
        state = "SERVICE_CLOSED"
        label = "Opens at 8:00 AM"
        message = "Queue service opens at 8:00 AM IST. Token booking remains open 24/7."
    elif ls_min <= minutes < le_min:
        state = "LUNCH_BREAK"
        label = "Lunch Break"
        message = f"Services are paused for Lunch Break ({cfg.lunch_start_time} – {cfg.lunch_end_time} IST). All waiting tokens are preserved and will resume at {cfg.lunch_end_time}."
    elif is_bank:
        if minutes >= bank_cl_min:
            state = "SERVICE_CLOSED"
            label = "Bank Closed"
            message = f"Bank working hours have ended for today (closed at {cfg.bank_closing_time} IST). All pending bank tokens remain saved; registration stays open 24/7."
        else:
            state = "OPEN"
            label = "Bank Open"
            message = "Live bank queue service is active."
    elif ds_min <= minutes < de_min:
        state = "DINNER_BREAK"
        label = "Night Dinner Time"
        message = "Night Dinner Time is in progress (7:30 PM – 8:30 PM IST). Please wait patiently and follow the queue. All waiting tokens remain safe."
    elif minutes >= hosp_cl_min:
        state = "SERVICE_CLOSED"
        label = "Hospital Closed"
        message = f"Hospital working hours have ended for today (closed at {cfg.closing_time} IST). All pending tokens remain saved; registration stays open 24/7."
    else:
        state = "OPEN"
        label = "Service Open"
        message = "Live queue service is active."

    return {
        "category": cat or "HOSPITAL",
        "state": state,
        "label": label,
        "message": message,
        "lunch_start_time": cfg.lunch_start_time,
        "lunch_end_time": cfg.lunch_end_time,
        "closing_time": cfg.bank_closing_time if is_bank else cfg.closing_time,
        "bank_closing_time": cfg.bank_closing_time,
        "hospital_closing_time": cfg.closing_time,
        "tv_announcements_paused": bool(cfg.tv_announcements_paused),
        "timezone": "Asia/Kolkata",
        "server_time_ist": now_ist.strftime("%Y-%m-%d %H:%M:%S"),
        "display_time_ist": now_ist.strftime("%I:%M:%S %p"),
        "display_date_ist": now_ist.strftime("%d %b %Y"),
    }


def maybe_broadcast_scheduled_announcements(now_dt=None):
    """
    Trigger once-per-day server-side announcements:
      - Bank Closing:     6:00 PM IST (BANK_CLOSED)
      - Hospital Dinner:  7:30 PM IST (DINNER_BREAK)
      - Hospital Closing: 9:30 PM IST (SERVICE_CLOSED)
    Persisted in QueueConfig so restarts/reconnects never duplicate them.
    """
    from zoneinfo import ZoneInfo

    ist = ZoneInfo("Asia/Kolkata")
    now_ist = (now_dt or timezone.now()).astimezone(ist)
    today_ist = now_ist.date()
    minutes = now_ist.hour * 60 + now_ist.minute
    cfg = QueueConfig.get_solo()
    bank_cl_min = _parse_hhmm_minutes(getattr(cfg, "bank_closing_time", "18:00"), 18 * 60)
    hosp_cl_min = _parse_hhmm_minutes(cfg.closing_time, 21 * 60 + 30)
    fired = []

    if minutes >= bank_cl_min and cfg.last_bank_closing_announced_date != today_ist:
        cfg.last_bank_closing_announced_date = today_ist
        cfg.save(update_fields=["last_bank_closing_announced_date", "updated_at"])
        sched = get_service_schedule_status(now_ist, category=TokenCategory.BANK)
        broadcast_queue_update(
            queue_key="schedule:BANK",
            event_type="scheduled_announcement",
            extra={
                "kind": "BANK_CLOSED",
                "category": TokenCategory.BANK,
                "announce_key": f"{today_ist.isoformat()}:BANK_CLOSED",
                "schedule": sched,
            },
        )
        fired.append("BANK_CLOSED")

    if 19 * 60 + 30 <= minutes < 20 * 60 + 30 and cfg.last_dinner_announced_date != today_ist:
        cfg.last_dinner_announced_date = today_ist
        cfg.save(update_fields=["last_dinner_announced_date", "updated_at"])
        sched = get_service_schedule_status(now_ist, category=TokenCategory.HOSPITAL)
        broadcast_queue_update(
            queue_key="schedule:HOSPITAL",
            event_type="scheduled_announcement",
            extra={
                "kind": "DINNER_BREAK",
                "category": TokenCategory.HOSPITAL,
                "announce_key": f"{today_ist.isoformat()}:DINNER_BREAK",
                "schedule": sched,
            },
        )
        fired.append("DINNER_BREAK")

    if minutes >= hosp_cl_min and cfg.last_closing_announced_date != today_ist:
        cfg.last_closing_announced_date = today_ist
        cfg.save(update_fields=["last_closing_announced_date", "updated_at"])
        sched = get_service_schedule_status(now_ist, category=TokenCategory.HOSPITAL)
        broadcast_queue_update(
            queue_key="schedule:HOSPITAL",
            event_type="scheduled_announcement",
            extra={
                "kind": "SERVICE_CLOSED",
                "category": TokenCategory.HOSPITAL,
                "announce_key": f"{today_ist.isoformat()}:SERVICE_CLOSED",
                "schedule": sched,
            },
        )
        fired.append("SERVICE_CLOSED")

    return fired


def check_auto_no_shows():
    """Backwards-compatible wrapper returning marked NO_SHOW token numbers."""
    return process_queue_timers()["marked_no_show"]
