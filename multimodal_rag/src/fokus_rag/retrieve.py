"""Hybrid multimodal rank fusion combining text and visual slide retrieval."""

from __future__ import annotations

import math
from dataclasses import dataclass


@dataclass(frozen=True)
class RetrievalHit:
    """One retrieved slide result with channel attribution and similarity score."""

    doc_id: str
    page_number: int
    score: float
    channel: str
    text_snippet: str
    image_path: str


def _channel_zscores(hits: list[RetrievalHit]) -> dict[tuple[str, int], float]:
    """Compute sample-size-normalised z-scores in [-1, 1] for one retrieval channel."""
    if len(hits) < 2:
        return {(h.doc_id, h.page_number): 1.0 if h.score > 0.0 else 0.0 for h in hits}
    scores = [h.score for h in hits]
    n = len(scores)
    mean = sum(scores) / n
    variance = sum((s - mean) ** 2 for s in scores) / n
    std = math.sqrt(variance)
    if std < 1e-6:
        return {(h.doc_id, h.page_number): 0.0 for h in hits}
    max_z = math.sqrt(n - 1)
    return {(h.doc_id, h.page_number): ((h.score - mean) / std) / max_z for h in hits}


def zscore_multimodal_fusion(
    text_hits: list[RetrievalHit],
    vision_hits: list[RetrievalHit],
    *,
    top_k: int = 3,
    min_text_score: float = 0.40,
    min_vision_score: float = 0.20,
    agreement_bonus: float = 0.25,
) -> list[RetrievalHit]:
    """Fuse text and CLIP hits via sample-size-normalised z-scores across channels.

    Each channel is gated at an absolute similarity floor before it scores anything. A
    z-score only says how far a hit stands out inside its own channel, so a weak text hit
    among weaker ones would otherwise look like a confident match. all-MiniLM-L6-v2 gives
    unrelated text up to about 0.35 cosine, hence the 0.40 text floor. CLIP text-to-image
    similarity sits lower overall, hence the 0.20 vision floor.
    """
    if top_k <= 0:
        raise ValueError("top_k must be positive.")

    text_map = {(h.doc_id, h.page_number): h for h in text_hits}
    vision_map = {(h.doc_id, h.page_number): h for h in vision_hits}
    all_keys = set(text_map) | set(vision_map)

    z_text = _channel_zscores(text_hits)
    z_vision = _channel_zscores(vision_hits)

    scored: list[tuple[tuple[str, int], float, str, RetrievalHit]] = []
    for key in all_keys:
        t_hit = text_map.get(key)
        v_hit = vision_map.get(key)
        t_val = z_text[key] if (t_hit is not None and t_hit.score >= min_text_score) else 0.0
        v_val = z_vision[key] if (v_hit is not None and v_hit.score >= min_vision_score) else 0.0

        t_pos = max(0.0, t_val)
        v_pos = max(0.0, v_val)
        combined = max(t_pos, v_pos) + agreement_bonus * min(t_pos, v_pos)

        channels: list[str] = []
        if t_pos > 0.0:
            channels.append("text")
        if v_pos > 0.0:
            channels.append("vision")
        channel_label = "+".join(channels) if channels else ("text" if t_hit else "vision")

        rep = t_hit if (t_hit is not None and len(t_hit.text_snippet) > 0) else v_hit
        assert rep is not None
        scored.append((key, combined, channel_label, rep))

    scored.sort(key=lambda item: (-item[1], item[0][1]))
    return [
        RetrievalHit(
            doc_id=rep.doc_id,
            page_number=rep.page_number,
            score=score,
            channel=channel_label,
            text_snippet=rep.text_snippet,
            image_path=rep.image_path,
        )
        for _, score, channel_label, rep in scored[:top_k]
    ]


def reciprocal_rank_fusion(
    text_hits: list[RetrievalHit],
    vision_hits: list[RetrievalHit],
    *,
    top_k: int = 3,
    rrf_k: int = 60,
    text_weight: float = 1.0,
    vision_weight: float = 1.0,
) -> list[RetrievalHit]:
    """Fuse text and CLIP visual rankings without mixing incompatible cosine scales."""
    if top_k <= 0:
        raise ValueError("top_k must be positive.")
    if rrf_k <= 0:
        raise ValueError("rrf_k must be positive.")

    fused_scores: dict[tuple[str, int], float] = {}
    best_hit: dict[tuple[str, int], RetrievalHit] = {}
    seen_channels: dict[tuple[str, int], set[str]] = {}

    for rank, hit in enumerate(text_hits, start=1):
        key = (hit.doc_id, hit.page_number)
        fused_scores[key] = fused_scores.get(key, 0.0) + text_weight / (rrf_k + rank)
        best_hit[key] = hit
        seen_channels.setdefault(key, set()).add("text")

    for rank, hit in enumerate(vision_hits, start=1):
        key = (hit.doc_id, hit.page_number)
        fused_scores[key] = fused_scores.get(key, 0.0) + vision_weight / (rrf_k + rank)
        if key not in best_hit or len(hit.text_snippet) > len(best_hit[key].text_snippet):
            best_hit[key] = hit
        seen_channels.setdefault(key, set()).add("vision")

    ordered = sorted(fused_scores.items(), key=lambda pair: (-pair[1], pair[0][1]))
    results: list[RetrievalHit] = []
    for key, score in ordered[:top_k]:
        rep = best_hit[key]
        channels = "+".join(sorted(seen_channels[key]))
        results.append(
            RetrievalHit(
                doc_id=rep.doc_id,
                page_number=rep.page_number,
                score=score,
                channel=channels,
                text_snippet=rep.text_snippet,
                image_path=rep.image_path,
            )
        )
    return results
