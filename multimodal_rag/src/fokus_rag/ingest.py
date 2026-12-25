"""PDF slide ingestion extracting both selectable text chunks and rendered PNG images."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import pypdfium2 as pdfium
from pypdf import PdfReader


@dataclass(frozen=True)
class SlidePage:
    """One ingested lecture slide with both text chunks and a rendered visual image."""

    doc_id: str
    page_number: int
    text: str
    chunks: list[str]
    image_path: Path


def chunk_text(text: str, *, chunk_size: int = 450, overlap: int = 80) -> list[str]:
    """Split cleaned text into overlapping word-boundary chunks."""
    if chunk_size <= 0:
        raise ValueError("chunk_size must be positive.")
    if overlap < 0 or overlap >= chunk_size:
        raise ValueError("overlap must be non-negative and smaller than chunk_size.")

    cleaned = " ".join(text.split())
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size:
        return [cleaned]

    chunks: list[str] = []
    start = 0
    step = chunk_size - overlap
    while start < len(cleaned):
        end = min(start + chunk_size, len(cleaned))
        if end < len(cleaned):
            space = cleaned.rfind(" ", start, end)
            if space > start + chunk_size // 3:
                end = space
        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= len(cleaned):
            break
        start = max(start + step, end - overlap)
    return chunks


def ingest_pdf(
    pdf_path: str | Path,
    output_image_dir: str | Path,
    *,
    doc_id: str | None = None,
    dpi: int = 150,
    chunk_size: int = 450,
    overlap: int = 80,
) -> list[SlidePage]:
    """Render every PDF slide to a PNG image and extract overlapping text chunks."""
    source = Path(pdf_path)
    if not source.exists():
        raise FileNotFoundError(f"PDF not found at {source}")

    image_dir = Path(output_image_dir)
    image_dir.mkdir(parents=True, exist_ok=True)
    document_name = doc_id or source.stem

    reader = PdfReader(str(source))
    pdf_doc = pdfium.PdfDocument(str(source))
    scale = dpi / 72.0

    if len(reader.pages) != len(pdf_doc):
        raise RuntimeError("Page count mismatch between pypdf and pypdfium2.")

    slides: list[SlidePage] = []
    try:
        for index in range(len(pdf_doc)):
            page_number = index + 1
            raw_text = reader.pages[index].extract_text() or ""
            cleaned_text = " ".join(raw_text.split())
            chunks = chunk_text(cleaned_text, chunk_size=chunk_size, overlap=overlap)

            page = pdf_doc[index]
            bitmap = page.render(scale=scale)
            pil_image = bitmap.to_pil()
            image_path = image_dir / f"{document_name}_page_{page_number:03d}.png"
            pil_image.save(image_path)
            bitmap.close()
            page.close()

            slides.append(
                SlidePage(
                    doc_id=document_name,
                    page_number=page_number,
                    text=cleaned_text,
                    chunks=chunks,
                    image_path=image_path,
                )
            )
    finally:
        pdf_doc.close()

    return slides
