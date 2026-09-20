from fastapi import Header

from .config import get_settings
from .errors import MLServiceError


def verify_internal_key(x_internal_key: str | None = Header(default=None)) -> None:
    settings = get_settings()
    if settings.internal_key and x_internal_key != settings.internal_key:
        raise MLServiceError("UNAUTHORIZED", "Invalid or missing X-Internal-Key", 401)
