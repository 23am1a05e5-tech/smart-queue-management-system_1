"""SMS notification integration supporting Twilio, MSG91, and local DB logging fallback."""
import base64
import json
import os
import urllib.error
import urllib.parse
import urllib.request

from tokens_app.models import SMSNotification


def _send_via_twilio(phone: str, message: str):
    sid = os.getenv("TWILIO_ACCOUNT_SID", "")
    auth = os.getenv("TWILIO_AUTH_TOKEN", "")
    from_num = os.getenv("TWILIO_FROM_NUMBER", "")
    if not (sid and auth and from_num):
        return "LOGGED", "TWILIO", "Twilio credentials not configured; message logged locally."
    url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
    data = urllib.parse.urlencode({"From": from_num, "To": phone, "Body": message}).encode("utf-8")
    creds = base64.b64encode(f"{sid}:{auth}".encode("utf-8")).decode("ascii")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Authorization": f"Basic {creds}", "Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            if 200 <= resp.status < 300:
                return "SENT", "TWILIO", ""
            return "FAILED", "TWILIO", f"HTTP {resp.status}"
    except Exception as exc:
        return "FAILED", "TWILIO", str(exc)


def _send_via_msg91(phone: str, message: str):
    auth_key = os.getenv("MSG91_AUTH_KEY", "")
    sender_id = os.getenv("MSG91_SENDER_ID", "SMRTQU")
    if not auth_key:
        return "LOGGED", "MSG91", "MSG91_AUTH_KEY not configured; message logged locally."
    url = "https://control.msg91.com/api/v5/flow/"
    digits = "".join(ch for ch in phone if ch.isdigit())
    if len(digits) == 10:
        digits = "91" + digits
    payload = json.dumps(
        {
            "sender": sender_id,
            "mobiles": digits,
            "message": message,
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=payload,
        headers={"authkey": auth_key, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            if 200 <= resp.status < 300:
                return "SENT", "MSG91", ""
            return "FAILED", "MSG91", f"HTTP {resp.status}"
    except Exception as exc:
        return "FAILED", "MSG91", str(exc)


def send_token_sms(token, event_type: str, message: str) -> SMSNotification:
    """Send SMS via configured provider (twilio/msg91/console) and persist delivery record in SQL."""
    user = token.customer
    phone = (user.phone or "").strip()
    provider_cfg = os.getenv("SMS_PROVIDER", "console").strip().lower()

    if not phone:
        status, provider, err = "FAILED", provider_cfg.upper(), "Customer phone number missing."
    elif provider_cfg == "twilio":
        status, provider, err = _send_via_twilio(phone, message)
    elif provider_cfg == "msg91":
        status, provider, err = _send_via_msg91(phone, message)
    else:
        status, provider, err = "LOGGED", "CONSOLE", ""

    return SMSNotification.objects.create(
        token=token,
        user=user,
        phone=phone,
        event_type=event_type,
        message=message,
        provider=provider,
        status=status,
        error_message=err,
    )
