from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

SUPPORTED_MODELS: list[str] = ["baseline", "dpdfnet2", "dpdfnet4"]

# Phase 7 spike (docs/06-ML-PLAN.md): all three variants clear the dev-machine
# hop-time budget, so all are live-candidates for now. VPS re-validation still
# owed before this list (and ADR-013) can be called final.
LIVE_MODELS: list[str] = ["baseline", "dpdfnet2", "dpdfnet4"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(case_sensitive=False)

    default_model: str = "dpdfnet2"
    internal_key: str | None = None
    port: int = 8000
    live_pool_size: int = 2


@lru_cache
def get_settings() -> Settings:
    return Settings()
