import json
from functools import cached_property
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BACKEND_DIR / "data"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore", env_ignore_empty=True)

    nebius_api_key_backup: str = ""  # used when the primary key fails (auth, rate limit, outage)
    nebius_api_key: str = ""
    nebius_base_url: str = "https://api.tokenfactory.nebius.com/v1/"
    model_agent: str = "nvidia/Nemotron-3_5-Lightning"
    model_embed: str = "Qwen/Qwen3-Embedding-8B"
    model_judge: str = "openai/gpt-oss-120b"
    model_vision: str = "nvidia/Nemotron-3.5-Super-VL"
    pricing_json: str = '{"nvidia/Nemotron-3_5-Lightning":[0.06,0.24],"openai/gpt-oss-120b":[0.15,0.60],"Qwen/Qwen3-Embedding-8B":[0.01,0],"nvidia/Nemotron-3.5-Super-VL":[0.30,0.90],"nvidia/nemotron-3-super-120b-a12b":[0.30,0.90],"claude-haiku-5-5":[0.10,0.50],"claude-sonnet-5-5":[2.00,10.00],"gpt-5.4-mini":[0.75,4.50]}'
    provider_label: str = "Nebius Token Factory"
    endpoint_label: str = "serverless"
    data_residency_label: str = "Global (serverless)"
    zdr_enabled: bool = True

    llm_enabled: bool = False  # cost kill switch: no model calls and a read-only API unless LLM_ENABLED=true
    llm_json_mode: str = "json_schema"
    llm_tools: str = "native"
    llm_disable_thinking: bool = True
    llm_cache: str = "readwrite"
    llm_concurrency: int = 16

    pipeline_mode: str = "real"
    include_threshold: float = 0.5
    review_threshold: float = 0.8
    search_max_tool_calls: int = 8
    max_candidates: int = 200

    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/postgres"
    cors_origins: str = "http://localhost:3000"
    public_api_base_url: str = "http://localhost:8000"
    n8n_outbound_webhook_url: str = ""

    # Eval baselines only (synthetic data, PRD rule 3): closed models never run in the product path.
    openai_api_key: str = ""
    openai_api_key_secondary: str = ""
    anthropic_api_key: str = ""
    openai_model: str = ""  # chosen from the key's model list when the key is added
    baseline_base_url: str = "https://api.openai.com/v1/"
    baseline_api_key: str = ""
    baseline_model: str = ""
    baseline_price_in: float | None = None
    baseline_price_out: float | None = None

    @property
    def db_url(self) -> str:
        u = self.database_url
        return u.replace("postgresql://", "postgresql+psycopg://", 1).replace("postgres://", "postgresql+psycopg://", 1)

    @cached_property
    def pricing(self) -> dict[str, list[float]]:
        p = {**json.loads(Settings.model_fields["pricing_json"].default), **json.loads(self.pricing_json)}
        if self.baseline_model and self.baseline_price_in is not None:
            p[self.baseline_model] = [self.baseline_price_in, self.baseline_price_out or 0.0]
        return p


settings = Settings()
