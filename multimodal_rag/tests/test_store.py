"""Unit tests for ChromaDB multimodal storage and evaluation metrics."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from fokus_rag.eval import EvalExample, evaluate_store, reciprocal_rank
from fokus_rag.ingest import SlidePage
from fokus_rag.store import MultimodalVectorStore


class _KeywordEmbedder:
    """Tiny deterministic encoder mapping topic tokens onto orthogonal unit vectors."""

    VOCAB = ("sql", "rls", "docker", "dfa", "neural")

    def _vec(self, text: str) -> list[float]:
        low = text.lower()
        arr = np.array([1.0 if tok in low else 0.0 for tok in self.VOCAB], dtype=np.float32)
        if float(arr.sum()) == 0.0:
            arr = np.full(len(self.VOCAB), 0.1, dtype=np.float32)
        return (arr / np.linalg.norm(arr)).tolist()

    def encode_texts(self, texts: list[str]) -> list[list[float]]:
        return [self._vec(t) for t in texts]

    def encode_images(self, image_paths: list[Path]) -> list[list[float]]:
        return [self._vec(p.stem) for p in image_paths]

    def encode_query(self, query: str) -> list[float]:
        return self._vec(query)


def test_chromadb_multimodal_store_and_evaluator(tmp_path: Path) -> None:
    slides = [
        SlidePage(
            "d",
            1,
            "SQL joins and B-tree indexes",
            ["SQL joins and B-tree indexes"],
            tmp_path / "p1_sql.png",
        ),
        SlidePage(
            "d", 2, "Postgres RLS policies", ["Postgres RLS policies"], tmp_path / "p2_rls.png"
        ),
        # Diagram slide with no selectable text, recognisable visually via image path
        SlidePage("d", 3, "", [], tmp_path / "p3_docker.png"),
        SlidePage("d", 4, "", [], tmp_path / "p4_dfa.png"),
    ]
    enc = _KeywordEmbedder()
    store = MultimodalVectorStore(enc, enc, persist_dir=tmp_path / "chroma")
    store.reset()
    counts = store.index_slides(slides)
    assert counts == {"text_chunks": 2, "slide_images": 4}

    examples = [
        EvalExample("How do SQL indexes work?", [1], "text_slide"),
        EvalExample("Explain RLS rules", [2], "text_slide"),
        EvalExample("Docker containers diagram", [3], "diagram_slide"),
        EvalExample("DFA automaton diagram", [4], "diagram_slide"),
    ]
    metrics = {m.mode: m for m in evaluate_store(store, examples)}
    # Text-only misses both diagram slides (0.50), while hybrid RRF retrieves all 4 (1.00)
    assert metrics["text_only"].recall_at_1 == pytest.approx(0.5)
    assert metrics["hybrid_rrf"].recall_at_1 == pytest.approx(1.0)
    assert metrics["hybrid_rrf"].by_category["diagram_slide"]["recall_at_1"] == pytest.approx(1.0)


def test_reciprocal_rank_helper() -> None:
    assert reciprocal_rank([4, 2, 1], [4]) == pytest.approx(1.0)
    assert reciprocal_rank([4, 2, 1], [2]) == pytest.approx(0.5)
    assert reciprocal_rank([4, 2, 1], [9]) == pytest.approx(0.0)
