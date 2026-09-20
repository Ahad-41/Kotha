from fastapi import APIRouter

from ..enhancers.base import ModelInfo
from ..enhancers.registry import registry

router = APIRouter()


@router.get("/v1/models", response_model=list[ModelInfo])
def list_models() -> list[ModelInfo]:
    return registry.list_models()
