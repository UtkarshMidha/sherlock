from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.schemas import Health, HealthModels

app = FastAPI(title="Auskunft API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", response_model=Health)
def health() -> Health:
    return Health(
        pipeline_mode="stub" if settings.pipeline_mode == "stub" else "real",
        provider=settings.provider_label,
        models=HealthModels(agent=settings.model_agent, embed=settings.model_embed, judge=settings.model_judge),
        endpoint_label=settings.endpoint_label,
        data_residency=settings.data_residency_label,
        zdr_enabled=settings.zdr_enabled,
    )
