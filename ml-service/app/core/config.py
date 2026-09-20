from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

SUPPORTED_MODELS: list[str] = ["baseline", "dpdfnet2", "dpdfnet4"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(case_sensitive=False)

    default_model: str = "dpdfnet2"
    internal_key: str | None = None
    port: int = 8000


@lru_cache
def get_settings() -> Settings:
    return Settings()
