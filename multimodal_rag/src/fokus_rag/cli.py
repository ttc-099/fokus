"""Command-line entry point for indexing slides, asking questions and running evaluations."""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from pathlib import Path

from fokus_rag.answer import generate_grounded_answer
from fokus_rag.embedders import ClipMultimodalEmbedder, SentenceTransformerEmbedder
from fokus_rag.eval import evaluate_store, load_eval_set
from fokus_rag.ingest import ingest_pdf
from fokus_rag.store import MultimodalVectorStore


def _open_store(persist_dir: Path) -> MultimodalVectorStore:
    text_encoder = SentenceTransformerEmbedder()
    vision_encoder = ClipMultimodalEmbedder()
    return MultimodalVectorStore(
        text_encoder=text_encoder,
        vision_encoder=vision_encoder,
        persist_dir=persist_dir,
    )


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="fokus-rag",
        description="Multimodal lecture-slide RAG companion CLI for FOKUS.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_idx = sub.add_parser("index", help="Ingest a lecture PDF into ChromaDB.")
    p_idx.add_argument("pdf", type=Path, help="Path to the lecture PDF.")
    p_idx.add_argument("--db-dir", type=Path, default=Path(".fokus_chroma"))
    p_idx.add_argument("--images-dir", type=Path, default=Path(".fokus_slides"))
    p_idx.add_argument("--reset", action="store_true", help="Clear existing index first.")

    p_ask = sub.add_parser("ask", help="Query indexed lecture slides.")
    p_ask.add_argument("question", type=str, help="Student question to answer.")
    p_ask.add_argument("--db-dir", type=Path, default=Path(".fokus_chroma"))
    p_ask.add_argument(
        "--mode",
        choices=("hybrid", "text", "vision"),
        default="hybrid",
        help="Retrieval channel.",
    )
    p_ask.add_argument("--top-k", type=int, default=3)

    p_eval = sub.add_parser("eval", help="Run retrieval benchmark over a PDF and JSON test set.")
    p_eval.add_argument("--pdf", type=Path, required=True)
    p_eval.add_argument("--questions", type=Path, required=True)
    p_eval.add_argument("--db-dir", type=Path, default=Path(".fokus_chroma_eval"))
    p_eval.add_argument("--images-dir", type=Path, default=Path(".fokus_slides_eval"))
    p_eval.add_argument("--out-json", type=Path, default=None)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)

    if args.command == "index":
        slides = ingest_pdf(args.pdf, args.images_dir)
        store = _open_store(args.db_dir)
        if args.reset:
            store.reset()
        counts = store.index_slides(slides)
        print(
            f"Indexed {len(slides)} slides ({counts['text_chunks']} text chunks, "
            f"{counts['slide_images']} visual pages) into {args.db_dir}"
        )
        return 0

    if args.command == "ask":
        store = _open_store(args.db_dir)
        if args.mode == "text":
            hits = store.query_text(args.question, top_k=args.top_k)
        elif args.mode == "vision":
            hits = store.query_vision(args.question, top_k=args.top_k)
        else:
            hits = store.query_hybrid_zscore(args.question, top_k=args.top_k)
        response = generate_grounded_answer(args.question, hits)
        print(response.answer)
        if response.citations:
            print("Sources", ", ".join(response.citations))
        return 0

    if args.command == "eval":
        slides = ingest_pdf(args.pdf, args.images_dir)
        store = _open_store(args.db_dir)
        store.reset()
        store.index_slides(slides)
        examples = load_eval_set(args.questions)
        metrics = evaluate_store(store, examples)
        for m in metrics:
            print(
                f"{m.mode:12s} | R@1 {m.recall_at_1:.3f} | R@3 {m.recall_at_3:.3f} | "
                f"MRR {m.mrr:.3f} | {m.mean_latency_ms:.1f} ms"
            )
            for cat, stats in m.by_category.items():
                print(
                    f"  {cat:14s} (n={int(stats['count'])}) | "
                    f"R@1 {stats['recall_at_1']:.3f} | R@3 {stats['recall_at_3']:.3f} | "
                    f"MRR {stats['mrr']:.3f}"
                )
        if args.out_json is not None:
            args.out_json.parent.mkdir(parents=True, exist_ok=True)
            args.out_json.write_text(
                json.dumps([asdict(m) for m in metrics], indent=2),
                encoding="utf-8",
            )
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
