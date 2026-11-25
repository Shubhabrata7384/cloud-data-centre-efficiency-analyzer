"""API v1 router aggregation."""

from fastapi import APIRouter

from app.api.v1.calculate import router as calculate_router
from app.api.v1.compare import router as compare_router
from app.api.v1.configurations import router as configurations_router

v1_router = APIRouter(prefix="/api/v1")
v1_router.include_router(calculate_router)
v1_router.include_router(compare_router)
v1_router.include_router(configurations_router)
