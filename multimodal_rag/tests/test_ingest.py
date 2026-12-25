"""Unit tests for PDF slide ingestion and overlapping text chunking."""

from __future__ import annotations

from pathlib import Path

import pytest

from fokus_rag.ingest import chunk_text, ingest_pdf

SAMPLE_PDF = Path(__file__).resolve().parents[1] / "sample_data" / "cs_systems_slides.pdf"


def test_chunk_text_creates_overlapping_windows_without_losing_words() -> None:
    text = " ".join(f"token{i}" for i in range(120))
    chunks = chunk_text(text, chunk_size=120, overlap=30)
    assert len(chunks) > 2
    assert chunks[0].startswith("token0")
    assert chunks[-1].endswith("token119")
    for prev, curr in zip(chunks, chunks[1:], strict=False):
        prev_words = set(prev.split())
        curr_words = set(curr.split())
        assert prev_words & curr_words


def test_chunk_text_rejects_invalid_window_parameters() -> None:
    with pytest.raises(ValueError, match="chunk_size"):
        chunk_text("hello", chunk_size=0)
    with pytest.raises(ValueError, match="overlap"):
        chunk_text("hello", chunk_size=50, overlap=50)
    assert chunk_text("   \n\t  ") == []


def test_ingest_pdf_extracts_text_and_renders_all_slide_pngs(tmp_path: Path) -> None:
    slides = ingest_pdf(SAMPLE_PDF, tmp_path / "imgs", dpi=96)
    assert len(slides) == 10
    # Text slides (1-5) have selectable chunks; raster diagram slides (6-10) still render PNGs
    for slide in slides[:5]:
        assert len(slide.chunks) >= 1
        assert slide.image_path.exists()
    for slide in slides[5:]:
        assert slide.image_path.exists()
        assert slide.image_path.stat().st_size > 1000
