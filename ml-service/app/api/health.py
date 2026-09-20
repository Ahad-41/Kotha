from fastapi import APIRouter

from ..enhancers.registry import registry

router = APIRouter()


@router.get("/health")
def health() -> dict:
    return {
        "status": "ok" if registry.is_ready() else "loading",
        "models": [enhancer_info.id for enhancer_info in registry.list_models()],
    }
