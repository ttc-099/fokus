"""Persistent ChromaDB vector store for text chunks and CLIP slide images."""

from __future__ import annotations

from pathlib import Path

import chromadb

from fokus_rag.embedders import TextEncoder, VisionTextEncoder
from fokus_rag.ingest import SlidePage
from fokus_rag.retrieve import RetrievalHit, reciprocal_rank_fusion, zscore_multimodal_fusion


class MultimodalVectorStore:
    """Stores slide text embeddings and slide image embeddings in two ChromaDB collections."""

    def __init__(
        self,
        text_encoder: TextEncoder,
        vision_encoder: VisionTextEncoder,
        *,
        persist_dir: str | Path | None = None,
    ) -> None:
        self.text_encoder = text_encoder
        self.vision_encoder = vision_encoder
        if persist_dir is not None:
            persist_path = Path(persist_dir)
            persist_path.mkdir(parents=True, exist_ok=True)
            self._client = chromadb.PersistentClient(path=str(persist_path))
        else:
            self._client = chromadb.EphemeralClient()

        self._text_collection = self._client.get_or_create_collection(
            name="slide_text_chunks",
            metadata={"hnsw:space": "cosine"},
        )
        self._vision_collection = self._client.get_or_create_collection(
            name="slide_images",
            metadata={"hnsw:space": "cosine"},
        )

    def reset(self) -> None:
        """Delete and recreate both collections cleanly."""
        for name in ("slide_text_chunks", "slide_images"):
            self._client.delete_collection(name)
        self._text_collection = self._client.get_or_create_collection(
            name="slide_text_chunks",
            metadata={"hnsw:space": "cosine"},
        )
        self._vision_collection = self._client.get_or_create_collection(
            name="slide_images",
            metadata={"hnsw:space": "cosine"},
        )

    def index_slides(self, slides: list[SlidePage]) -> dict[str, int]:
        """Embed and upsert both text chunks and slide images into ChromaDB."""
        chunk_ids: list[str] = []
        chunk_docs: list[str] = []
        chunk_meta: list[dict[str, str | int]] = []

        image_ids: list[str] = []
        image_paths: list[Path] = []
        image_docs: list[str] = []
        image_meta: list[dict[str, str | int]] = []

        for slide in slides:
            image_ids.append(f"{slide.doc_id}::p{slide.page_number}")
            image_paths.append(slide.image_path)
            image_docs.append(
                slide.text[:500] if slide.text else f"Visual slide {slide.page_number}"
            )
            image_meta.append(
                {
                    "doc_id": slide.doc_id,
                    "page_number": slide.page_number,
                    "image_path": str(slide.image_path),
                }
            )
            for chunk_idx, chunk in enumerate(slide.chunks):
                chunk_ids.append(f"{slide.doc_id}::p{slide.page_number}::c{chunk_idx}")
                chunk_docs.append(chunk)
                chunk_meta.append(
                    {
                        "doc_id": slide.doc_id,
                        "page_number": slide.page_number,
                        "chunk_index": chunk_idx,
                        "image_path": str(slide.image_path),
                    }
                )

        if chunk_docs:
            text_embeddings = self.text_encoder.encode_texts(chunk_docs)
            self._text_collection.upsert(
                ids=chunk_ids,
                embeddings=text_embeddings,
                documents=chunk_docs,
                metadatas=chunk_meta,
            )

        if image_paths:
            image_embeddings = self.vision_encoder.encode_images(image_paths)
            self._vision_collection.upsert(
                ids=image_ids,
                embeddings=image_embeddings,
                documents=image_docs,
                metadatas=image_meta,
            )

        return {"text_chunks": len(chunk_docs), "slide_images": len(image_paths)}

    def query_text(self, query: str, *, top_k: int = 5) -> list[RetrievalHit]:
        """Retrieve top slides using dense text embeddings deduplicated by page."""
        count = self._text_collection.count()
        if count == 0:
            return []
        query_vec = self.text_encoder.encode_texts([query])[0]
        raw = self._text_collection.query(
            query_embeddings=[query_vec],
            n_results=min(count, max(top_k * 3, top_k)),
            include=["documents", "metadatas", "distances"],
        )
        return self._dedupe_page_hits(raw, channel="text", top_k=top_k)

    def query_vision(self, query: str, *, top_k: int = 5) -> list[RetrievalHit]:
        """Retrieve top slides using CLIP text-to-image cosine similarity."""
        count = self._vision_collection.count()
        if count == 0:
            return []
        query_vec = self.vision_encoder.encode_query(query)
        raw = self._vision_collection.query(
            query_embeddings=[query_vec],
            n_results=min(count, top_k),
            include=["documents", "metadatas", "distances"],
        )
        return self._dedupe_page_hits(raw, channel="vision", top_k=top_k)

    def query_hybrid(
        self,
        query: str,
        *,
        top_k: int = 3,
        candidate_k: int = 10,
        rrf_k: int = 60,
        text_weight: float = 1.0,
        vision_weight: float = 1.0,
        min_text_score: float = 0.25,
        min_vision_score: float = 0.18,
    ) -> list[RetrievalHit]:
        """Run both channels, gate out noise hits and merge with Reciprocal Rank Fusion."""
        raw_text = self.query_text(query, top_k=candidate_k)
        raw_vision = self.query_vision(query, top_k=candidate_k)
        text_hits = [h for h in raw_text if h.score >= min_text_score]
        vision_hits = [h for h in raw_vision if h.score >= min_vision_score]
        if not text_hits and not vision_hits:
            text_hits, vision_hits = raw_text, raw_vision
        return reciprocal_rank_fusion(
            text_hits,
            vision_hits,
            top_k=top_k,
            rrf_k=rrf_k,
            text_weight=text_weight,
            vision_weight=vision_weight,
        )

    def query_hybrid_zscore(
        self,
        query: str,
        *,
        top_k: int = 3,
        candidate_k: int = 10,
        min_text_score: float = 0.40,
        min_vision_score: float = 0.20,
    ) -> list[RetrievalHit]:
        """Run both channels and fuse via per-channel z-scores above absolute similarity floors."""
        text_hits = self.query_text(query, top_k=candidate_k)
        vision_hits = self.query_vision(query, top_k=candidate_k)
        return zscore_multimodal_fusion(
            text_hits,
            vision_hits,
            top_k=top_k,
            min_text_score=min_text_score,
            min_vision_score=min_vision_score,
        )

    @staticmethod
    def _dedupe_page_hits(
        raw: dict[str, list[list[object]]],
        *,
        channel: str,
        top_k: int,
    ) -> list[RetrievalHit]:
        docs = raw["documents"][0]
        metas = raw["metadatas"][0]
        dists = raw["distances"][0]

        best_per_page: dict[tuple[str, int], RetrievalHit] = {}
        for doc, meta, dist in zip(docs, metas, dists, strict=True):
            doc_id = str(meta["doc_id"])
            page_num = int(meta["page_number"])
            image_path = str(meta["image_path"])
            similarity = 1.0 - float(dist)
            key = (doc_id, page_num)
            if key not in best_per_page or similarity > best_per_page[key].score:
                best_per_page[key] = RetrievalHit(
                    doc_id=doc_id,
                    page_number=page_num,
                    score=similarity,
                    channel=channel,
                    text_snippet=str(doc),
                    image_path=image_path,
                )

        ordered = sorted(best_per_page.values(), key=lambda h: (-h.score, h.page_number))
        return ordered[:top_k]
