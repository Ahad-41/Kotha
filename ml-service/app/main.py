from contextlib import asynccontextmanager

from fastapi import FastAPI

from .api import enhance, health, models, quality, stream, transcribe
from .core.config import LIVE_MODELS, get_settings
from .core.errors import MLServiceError, ml_service_error_handler
from .enhancers.registry import registry
from .streaming.pool import stream_pool_registry
from .transcription.service import transcription_service


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    registry.load_all(settings.default_model)
    # Build live-stream pools after the offline registry so StreamEnhancer's
    # own model resolution (dpdfnet.resolve_model) hits an already-warm cache.
    stream_pool_registry.load_all(LIVE_MODELS, settings.live_pool_size)
    transcription_service.load()
    yield


app = FastAPI(title="Kotha ML Service", lifespan=lifespan)
app.add_exception_handler(MLServiceError, ml_service_error_handler)

app.include_router(health.router)
app.include_router(models.router)
app.include_router(enhance.router)
app.include_router(transcribe.router)
app.include_router(quality.router)
app.include_router(stream.router)
