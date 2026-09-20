from contextlib import asynccontextmanager

from fastapi import FastAPI

from .api import enhance, health, models
from .core.config import get_settings
from .core.errors import MLServiceError, ml_service_error_handler
from .enhancers.registry import registry


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    registry.load_all(settings.default_model)
    yield


app = FastAPI(title="Kotha ML Service", lifespan=lifespan)
app.add_exception_handler(MLServiceError, ml_service_error_handler)

app.include_router(health.router)
app.include_router(models.router)
app.include_router(enhance.router)
