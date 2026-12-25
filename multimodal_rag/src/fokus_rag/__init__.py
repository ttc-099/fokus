"""Multimodal lecture-slide RAG companion package for FOKUS."""

from fokus_rag.answer import GroundedAnswer, generate_grounded_answer
from fokus_rag.eval import EvalExample, ModeMetrics, evaluate_store
from fokus_rag.ingest import SlidePage, chunk_text, ingest_pdf
from fokus_rag.retrieve import RetrievalHit, reciprocal_rank_fusion, zscore_multimodal_fusion
from fokus_rag.store import MultimodalVectorStore

__all__ = [
    "EvalExample",
    "GroundedAnswer",
    "ModeMetrics",
    "MultimodalVectorStore",
    "RetrievalHit",
    "SlidePage",
    "chunk_text",
    "evaluate_store",
    "generate_grounded_answer",
    "ingest_pdf",
    "reciprocal_rank_fusion",
    "zscore_multimodal_fusion",
]
