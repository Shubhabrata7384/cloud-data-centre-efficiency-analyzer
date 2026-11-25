"""Pydantic v2 response schemas with Decimal-safe JSON serialization."""

from pydantic import BaseModel

from app.core.units import PowerUnit
from app.schemas.common import JsonDecimal


class RecommendationSchema(BaseModel):
    """Rule-based efficiency recommendation item."""

    category: str
    severity: str
    title: str
    message: str


class PowerCalculationResponse(BaseModel):
    """Calculated data centre efficiency results and recommendations."""

    configuration_name: str | None = None
    unit: PowerUnit
    servers_power: JsonDecimal | None = None
    storage_power: JsonDecimal | None = None
    networking_power: JsonDecimal | None = None
    it_equipment_power: JsonDecimal
    cooling_power: JsonDecimal
    other_facility_power: JsonDecimal
    total_facility_power: JsonDecimal
    pue: JsonDecimal
    dcie: JsonDecimal
    it_share_percent: JsonDecimal
    cooling_share_percent: JsonDecimal
    other_share_percent: JsonDecimal
    efficiency_tier: str
    efficiency_status: str
    pue_explanation: str
    dcie_explanation: str
    ideal_pue_note: str
    recommendations: list[RecommendationSchema]


class ComparisonChartData(BaseModel):
    """Chart.js-friendly arrays for visual comparison."""

    labels: list[str]
    pue_values: list[JsonDecimal]
    dcie_values: list[JsonDecimal]
    it_power_values: list[JsonDecimal]
    cooling_power_values: list[JsonDecimal]
    other_power_values: list[JsonDecimal]


class CompareConfigurationsResponse(BaseModel):
    """Comparison summary, individual calculated configurations, and chart datasets."""

    unit: PowerUnit
    results: list[PowerCalculationResponse]
    best_configuration: str
    worst_configuration: str
    best_pue: JsonDecimal
    worst_pue: JsonDecimal
    best_dcie: JsonDecimal
    worst_dcie: JsonDecimal
    pue_spread: JsonDecimal
    dcie_spread: JsonDecimal
    equal_it_load: bool
    facility_power_difference: JsonDecimal | None = None
    is_tie: bool
    chart_data: ComparisonChartData
    recommendations: list[RecommendationSchema]


class SavedConfigurationItem(BaseModel):
    """Persisted configuration record retrieved from repository storage."""

    id: int
    configuration_name: str
    unit: PowerUnit
    servers_power: JsonDecimal | None = None
    storage_power: JsonDecimal | None = None
    networking_power: JsonDecimal | None = None
    it_equipment_power: JsonDecimal
    cooling_power: JsonDecimal
    other_facility_power: JsonDecimal
    total_facility_power: JsonDecimal
    pue: JsonDecimal
    dcie: JsonDecimal
    it_share_percent: JsonDecimal
    cooling_share_percent: JsonDecimal
    other_share_percent: JsonDecimal
    efficiency_tier: str
    efficiency_status: str
    created_at: str


class ConfigurationPageResponse(BaseModel):
    """Paginated response for listing saved configuration history (v1)."""

    enabled: bool
    items: list[SavedConfigurationItem]
    total: int
    limit: int
    offset: int


class ConfigurationListResponse(BaseModel):
    """Deprecated compatibility response for listing saved configuration history."""

    enabled: bool
    count: int
    configurations: list[SavedConfigurationItem]


class DeleteConfigurationResponse(BaseModel):
    """Response confirming deletion of a saved configuration."""

    deleted: bool
    id: int
    message: str


class LivenessResponse(BaseModel):
    """Liveness check response confirming process availability."""

    status: str
    service: str
    environment: str


class HealthResponse(BaseModel):
    """Readiness and legacy health check response."""

    status: str
    service: str
    environment: str
    database: str
    database_ok: bool
    history_auth_required: bool = False
