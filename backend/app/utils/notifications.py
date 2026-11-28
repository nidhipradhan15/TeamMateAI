from email.message import EmailMessage
import logging
import smtplib
from typing import Optional
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.collaboration import Notification
from app.models.user import User

logger = logging.getLogger(__name__)


def send_optional_email(to_email: str, subject: str, body_text: str) -> bool:
    """Send email only when SMTP credentials are configured. Returns True iff actually sent."""
    settings = get_settings()
    if not settings.email_configured:
        return False

    try:
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = settings.SMTP_FROM_EMAIL
        msg["To"] = to_email
        msg.set_content(body_text)

        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as server:
            if settings.SMTP_USE_TLS:
                server.starttls()
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(msg)
        return True
    except Exception as exc:
        logger.warning("Optional SMTP delivery failed for %s: %s", to_email, exc)
        return False


def create_notification(
    db: Session,
    *,
    user_id: str,
    notif_type: str,
    title: str,
    message: str,
    link: Optional[str] = None,
    send_email: bool = False,
) -> Notification:
    notif = Notification(
        user_id=user_id,
        type=notif_type,
        title=title,
        message=message,
        link=link,
    )
    db.add(notif)

    if send_email:
        user = db.query(User).filter(User.id == user_id).first()
        if user and user.notification_preferences.get("email"):
            send_optional_email(user.email, title, message)

    return notif
