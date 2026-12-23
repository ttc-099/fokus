"""Quantitative retrieval evaluation workflow comparing text, vision and hybrid RAG."""

from __future__ import annotations

import json
import time
from dataclasses import dataclass
from pathlib import Path

from fokus_rag.store import MultimodalVectorStore


@dataclass(frozen=True)
class EvalExample:
    """One labelled benchmark query with expected slide page numbers."""

    question: str
    expected_pages: list[int]
    category: str


@dataclass(frozen=True)
class ModeMetrics:
    """Aggregated retrieval metrics for one retrieval mode."""

    mode: str
    total: int
    recall_at_1: float
    recall_at_3: float
    mrr: float
    mean_latency_ms: float
    by_category: dict[str, dict[str, float]]


def load_eval_set(path: str | Path) -> list[EvalExample]:
    """Load labelled evaluation questions from JSON."""
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    return [
        EvalExample(
            question=str(item["question"]),
            expected_pages=[int(p) for p in item["expected_pages"]],
            category=str(item["category"]),
        )
        for item in raw
    ]


def reciprocal_rank(predicted_pages: list[int], expected_pages: list[int]) -> float:
    """Compute reciprocal rank of the first relevant slide in predicted_pages."""
    expected = set(expected_pages)
    for idx, page in enumerate(predicted_pages, start=1):
        if page in expected:
            return 1.0 / idx
    return 0.0


def evaluate_store(
    store: MultimodalVectorStore,
    examples: list[EvalExample],
    *,
    modes: tuple[str, ...] = ("text_only", "vision_only", "hybrid_rrf", "hybrid_zscore"),
) -> list[ModeMetrics]:
    """Benchmark retrieval modes across all labelled examples and by slide category."""
    if not examples:
        raise ValueError("Evaluation set cannot be empty.")

    results: list[ModeMetrics] = []
    for mode in modes:
        r1_hits = 0
        r3_hits = 0
        mrr_sum = 0.0
        latencies_ms: list[float] = []
        cat_buckets: dict[str, list[tuple[int, int, float]]] = {}

        for ex in examples:
            t0 = time.perf_counter()
            if mode == "text_only":
                hits = store.query_text(ex.question, top_k=3)
            elif mode == "vision_only":
                hits = store.query_vision(ex.question, top_k=3)
            elif mode == "hybrid_rrf":
                hits = store.query_hybrid(ex.question, top_k=3)
            elif mode == "hybrid_zscore":
                hits = store.query_hybrid_zscore(ex.question, top_k=3)
            else:
                raise ValueError(f"Unsupported retrieval mode {mode}.")
            latencies_ms.append((time.perf_counter() - t0) * 1000.0)

            pages = [hit.page_number for hit in hits]
            expected = set(ex.expected_pages)
            hit1 = 1 if pages[:1] and pages[0] in expected else 0
            hit3 = 1 if any(p in expected for p in pages[:3]) else 0
            rr = reciprocal_rank(pages[:3], ex.expected_pages)

            r1_hits += hit1
            r3_hits += hit3
            mrr_sum += rr
            cat_buckets.setdefault(ex.category, []).append((hit1, hit3, rr))

        n = len(examples)
        by_category: dict[str, dict[str, float]] = {}
        for cat, rows in sorted(cat_buckets.items()):
            cn = len(rows)
            by_category[cat] = {
                "count": float(cn),
                "recall_at_1": sum(r[0] for r in rows) / cn,
                "recall_at_3": sum(r[1] for r in rows) / cn,
                "mrr": sum(r[2] for r in rows) / cn,
            }

        results.append(
            ModeMetrics(
                mode=mode,
                total=n,
                recall_at_1=r1_hits / n,
                recall_at_3=r3_hits / n,
                mrr=mrr_sum / n,
                mean_latency_ms=sum(latencies_ms) / n,
                by_category=by_category,
            )
        )
    return results
