import os
import sys
import threading
import time
from django.apps import AppConfig

_scheduler_started = False


class TokensAppConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "tokens_app"

    def ready(self):
        global _scheduler_started
        if _scheduler_started:
            return
        # Only launch the background timer loop inside the actual ASGI/WSGI server process
        cmd = " ".join(sys.argv).lower()
        is_server = "daphne" in cmd or ("runserver" in cmd and os.environ.get("RUN_MAIN") == "true")
        if not is_server:
            return
        _scheduler_started = True

        def _loop():
            time.sleep(5)
            last_schedule_state = None
            while True:
                try:
                    from django.db import close_old_connections
                    from tokens_app.services import (
                        broadcast_queue_update,
                        get_service_schedule_status,
                        maybe_broadcast_scheduled_announcements,
                        process_queue_timers,
                    )

                    close_old_connections()
                    process_queue_timers()
                    maybe_broadcast_scheduled_announcements()

                    sched = get_service_schedule_status()
                    if sched["state"] != last_schedule_state:
                        last_schedule_state = sched["state"]
                        broadcast_queue_update(
                            queue_key="schedule",
                            event_type="schedule_changed",
                            extra={"schedule": sched},
                        )
                except Exception:
                    pass
                time.sleep(10)

        t = threading.Thread(target=_loop, daemon=True, name="smartqueue-auto-timer")
        t.start()
