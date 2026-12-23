"""Unit tests for Reciprocal Rank Fusion and grounded answer refusal gating."""

from __future__ import annotations

import pytest

from fokus_rag.answer import generate_grounded_answer
from fokus_rag.retrieve import RetrievalHit, reciprocal_rank_fusion, zscore_multimodal_fusion


def _hit(page: int, score: float, channel: str, text: str = "snippet") -> RetrievalHit:
    return RetrievalHit(
        doc_id="deck",
        page_number=page,
        score=score,
        channel=channel,
        text_snippet=text,
        image_path=f"/tmp/p{page}.png",
    )


def test_rrf_boosts_slides_confirmed_by_both_text_and_vision() -> None:
    text_hits = [_hit(1, 0.85, "text"), _hit(3, 0.72, "text"), _hit(2, 0.55, "text")]
    vision_hits = [_hit(3, 0.31, "vision"), _hit(6, 0.29, "vision"), _hit(1, 0.22, "vision")]

    fused = reciprocal_rank_fusion(text_hits, vision_hits, top_k=3, rrf_k=60)
    # Page 3 is rank 2 in text + rank 1 in vision, edging page 1 (rank 1 + rank 3)
    assert fused[0].page_number == 3
    assert fused[0].channel == "text+vision"
    assert fused[1].page_number == 1
    assert fused[2].page_number == 6
    assert fused[2].channel == "vision"


def test_rrf_validates_arguments() -> None:
    with pytest.raises(ValueError, match="top_k"):
        reciprocal_rank_fusion([], [], top_k=0)
    with pytest.raises(ValueError, match="rrf_k"):
        reciprocal_rank_fusion([], [], rrf_k=0)


def test_grounded_answer_refuses_below_threshold_and_cites_above() -> None:
    weak = generate_grounded_answer("unrelated", [_hit(1, 0.005, "text")], min_score=0.02)
    assert weak.refused is True
    assert weak.citations == []

    strong = generate_grounded_answer(
        "explain RLS",
        [_hit(2, 0.032, "text+vision", "Postgres RLS policies restrict rows")],
        min_score=0.01,
    )
    assert strong.refused is False
    assert strong.citations == ["[Slide p.2]"]
    assert "Slide p.2" in strong.answer


def test_zscore_fusion_lets_strong_vision_diagram_beat_mediocre_text() -> None:
    # Page 4 has a mediocre text match + runner-up vision score; page 7 is a clear vision winner
    text_hits = [_hit(4, 0.34, "text"), _hit(5, 0.19, "text"), _hit(3, 0.12, "text")]
    vision_hits = [
        _hit(7, 0.38, "vision"),
        _hit(9, 0.28, "vision"),
        _hit(4, 0.27, "vision"),
        _hit(1, 0.24, "vision"),
    ]
    fused = zscore_multimodal_fusion(text_hits, vision_hits, top_k=2)
    assert fused[0].page_number == 7
    assert fused[0].channel == "vision"


def test_zscore_fusion_gates_weak_text_channel_on_the_real_candidate_shape() -> None:
    # Real scores from the sample deck, question 13 (Docker versus virtual machines diagram).
    # The CLI fetches 5 text hits against 10 vision hits there. The best text hit is unrelated
    # slide 4 at 0.358, below the 0.40 floor for all-MiniLM-L6-v2, yet it forms a sharp peak
    # inside its own channel (z 0.898 against 0.763 for the diagram slide CLIP found).
    # It must not take first place.
    text_hits = [_hit(4, 0.358, "text"), _hit(5, 0.1978, "text"), _hit(3, 0.1202, "text")]
    text_hits += [_hit(1, 0.0794, "text"), _hit(2, 0.0571, "text")]
    vision_hits = [_hit(7, 0.3785, "vision"), _hit(9, 0.2987, "vision"), _hit(4, 0.2816, "vision")]
    vision_hits += [
        _hit(8, 0.2714, "vision"),
        _hit(3, 0.2662, "vision"),
        _hit(10, 0.2472, "vision"),
    ]
    vision_hits += [_hit(5, 0.2383, "vision"), _hit(1, 0.2202, "vision"), _hit(6, 0.2017, "vision")]
    vision_hits += [_hit(2, 0.1861, "vision")]

    fused = zscore_multimodal_fusion(text_hits, vision_hits, top_k=3)

    assert fused[0].page_number == 7
    assert fused[0].channel == "vision"
    # slide 4 keeps only its vision evidence, so its label carries no text channel
    runner_up = next(hit for hit in fused if hit.page_number == 4)
    assert runner_up.channel == "vision"


def test_zscore_fusion_keeps_strong_text_hits_above_the_floor() -> None:
    # A text hit above the floor still fuses normally and keeps its channel label
    text_hits = [_hit(2, 0.71, "text"), _hit(1, 0.26, "text")]
    vision_hits = [_hit(2, 0.29, "vision"), _hit(4, 0.26, "vision")]

    fused = zscore_multimodal_fusion(text_hits, vision_hits, top_k=2)

    assert fused[0].page_number == 2
    assert fused[0].channel == "text+vision"
