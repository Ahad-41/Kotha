from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

SUPPORTED_MODELS: list[str] = ["baseline", "dpdfnet2", "dpdfnet4"]

# Phase 0 VPS confirmation (PROJECT.md §6.A6, ADR-013, 2026-09-21):
# baseline and dpdfnet2 clear the streaming p99 gate with comfortable margin
# on a 2-vCPU VPS, including under concurrent load. dpdfnet4 technically
# clears the solo p99 gate but its 3x-parallel offline RTF (~0.95) leaves
# almost no headroom on a 2-vCPU box, so it's file-mode only for now.
LIVE_MODELS: list[str] = ["baseline", "dpdfnet2"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(case_sensitive=False)

    default_model: str = "dpdfnet2"
    internal_key: str | None = None
    port: int = 8000
    live_pool_size: int = 2


@lru_cache
def get_settings() -> Settings:
    return Settings()
