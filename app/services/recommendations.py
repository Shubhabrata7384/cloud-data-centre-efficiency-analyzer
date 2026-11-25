"""Compatibility wrapper re-exporting pure domain recommendation rules."""

from app.core.recommendations import (
    Recommendation,
    generate_comparison_recommendations,
    generate_recommendations,
)

__all__ = [
    "Recommendation",
    "generate_comparison_recommendations",
    "generate_recommendations",
]
