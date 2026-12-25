"""Generate a 10-slide sample CS lecture PDF mixing selectable text slides and raster diagrams."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def _load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = (
        [
            "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/liberation/LiberationSans-Bold.ttf",
        ]
        if bold
        else [
            "/usr/share/fonts/TTF/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/liberation/LiberationSans-Regular.ttf",
        ]
    )
    for path in candidates:
        if Path(path).exists():
            return ImageFont.truetype(path, size=size)
    return ImageFont.load_default()


def _new_canvas(title: str) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    img = Image.new("RGB", (1280, 720), "#ffffff")
    draw = ImageDraw.Draw(img)
    draw.rectangle([0, 0, 1280, 96], fill="#16324f")
    draw.text((48, 26), title, fill="#ffffff", font=_load_font(40, bold=True))
    return img, draw


def _build_diagram_dfa(out_path: Path) -> None:
    img, draw = _new_canvas("Finite State Machine (DFA) Accepting Binary Ending in 01")
    f_big = _load_font(34, bold=True)
    f_lbl = _load_font(28, bold=True)
    f_note = _load_font(26)

    centres = [(280, 360, "q0\nStart"), (640, 360, "q1\nSaw 0"), (1000, 360, "q2\nAccept")]
    for idx, (cx, cy, label) in enumerate(centres):
        r = 78
        fill = "#dcfce7" if idx == 2 else "#e0f2fe"
        outline = "#15803d" if idx == 2 else "#0369a1"
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=fill, outline=outline, width=5)
        if idx == 2:
            draw.ellipse(
                [cx - r + 12, cy - r + 12, cx + r - 12, cy + r - 12], outline=outline, width=4
            )
        draw.multiline_text((cx - 42, cy - 34), label, fill="#0f172a", font=f_lbl, align="center")

    # Arrows
    draw.line([(120, 360), (195, 360)], fill="#0f172a", width=5)
    draw.polygon([(198, 360), (180, 348), (180, 372)], fill="#0f172a")
    draw.line([(360, 360), (558, 360)], fill="#0f172a", width=5)
    draw.polygon([(560, 360), (542, 348), (542, 372)], fill="#0f172a")
    draw.text((445, 315), "0", fill="#0f172a", font=f_big)

    draw.line([(720, 360), (918, 360)], fill="#0f172a", width=5)
    draw.polygon([(920, 360), (902, 348), (902, 372)], fill="#0f172a")
    draw.text((805, 315), "1", fill="#0f172a", font=f_big)

    draw.arc([230, 175, 330, 290], start=180, end=360, fill="#0369a1", width=4)
    draw.text((268, 140), "1", fill="#0369a1", font=f_big)
    draw.arc([590, 175, 690, 290], start=180, end=360, fill="#0369a1", width=4)
    draw.text((628, 140), "0", fill="#0369a1", font=f_big)

    draw.text(
        (90, 560),
        "Deterministic Finite Automaton: double circle q2 marks the accepting state.",
        fill="#334155",
        font=f_note,
    )
    img.save(out_path)


def _build_diagram_docker_vm(out_path: Path) -> None:
    img, draw = _new_canvas("Docker Containers vs Virtual Machines Architecture")
    f_hdr = _load_font(32, bold=True)
    f_box = _load_font(26, bold=True)

    # Left: Containers
    draw.text((170, 130), "Docker Containers", fill="#0369a1", font=f_hdr)
    for idx, x0 in enumerate((90, 270, 450)):
        draw.rectangle([x0, 190, x0 + 150, 320], fill="#bae6fd", outline="#0284c7", width=3)
        draw.text((x0 + 26, 238), f"App {idx + 1}", fill="#0f172a", font=f_box)
    draw.rectangle([90, 340, 600, 425], fill="#38bdf8", outline="#0369a1", width=3)
    draw.text((240, 368), "Docker Engine", fill="#0f172a", font=f_box)
    draw.rectangle([90, 445, 600, 530], fill="#cbd5e1", outline="#475569", width=3)
    draw.text((210, 472), "Shared Host Linux Kernel", fill="#0f172a", font=f_box)
    draw.rectangle([90, 550, 600, 630], fill="#94a3b8", outline="#334155", width=3)
    draw.text((240, 575), "Physical Hardware", fill="#ffffff", font=f_box)

    # Right: VMs
    draw.text((810, 130), "Virtual Machines", fill="#b45309", font=f_hdr)
    for idx, x0 in enumerate((700, 960)):
        draw.rectangle([x0, 190, x0 + 220, 270], fill="#fde68a", outline="#d97706", width=3)
        draw.text((x0 + 62, 215), f"App {idx + 1}", fill="#0f172a", font=f_box)
        draw.rectangle([x0, 285, x0 + 220, 365], fill="#fcd34d", outline="#b45309", width=3)
        draw.text((x0 + 46, 310), f"Guest OS {idx + 1}", fill="#0f172a", font=f_box)
    draw.rectangle([700, 385, 1180, 465], fill="#fb923c", outline="#c2410c", width=3)
    draw.text((860, 410), "Hypervisor", fill="#0f172a", font=f_box)
    draw.rectangle([700, 485, 1180, 550], fill="#cbd5e1", outline="#475569", width=3)
    draw.text((875, 504), "Host OS", fill="#0f172a", font=f_box)
    draw.rectangle([700, 570, 1180, 630], fill="#94a3b8", outline="#334155", width=3)
    draw.text((825, 586), "Physical Hardware", fill="#ffffff", font=f_box)
    img.save(out_path)


def _build_diagram_nn(out_path: Path) -> None:
    img, draw = _new_canvas("Feedforward Neural Network Layers and Backpropagation")
    f_hdr = _load_font(28, bold=True)
    f_note = _load_font(26)

    layers = [
        (240, [240, 360, 480], "Input Layer", "#dbeafe", "#2563eb"),
        (540, [200, 310, 420, 530], "Hidden Layer 1", "#ede9fe", "#7c3aed"),
        (820, [250, 365, 480], "Hidden Layer 2", "#ede9fe", "#7c3aed"),
        (1060, [310, 430], "Output Layer", "#dcfce7", "#16a34a"),
    ]
    for i in range(len(layers) - 1):
        x1, ys1, *_ = layers[i]
        x2, ys2, *_ = layers[i + 1]
        for y1 in ys1:
            for y2 in ys2:
                draw.line([(x1, y1), (x2, y2)], fill="#94a3b8", width=2)

    for x, ys, label, fill, outline in layers:
        draw.text((x - 85, 125), label, fill=outline, font=f_hdr)
        for y in ys:
            r = 30
            draw.ellipse([x - r, y - r, x + r, y + r], fill=fill, outline=outline, width=4)

    draw.line([(260, 610), (1020, 610)], fill="#16a34a", width=5)
    draw.polygon([(1025, 610), (1002, 598), (1002, 622)], fill="#16a34a")
    draw.text((490, 570), "Forward Pass (Predictions)", fill="#16a34a", font=f_note)

    draw.line([(1020, 665), (260, 665)], fill="#dc2626", width=5)
    draw.polygon([(255, 665), (278, 653), (278, 677)], fill="#dc2626")
    draw.text((440, 626), "Backpropagation (Gradient Descent)", fill="#dc2626", font=f_note)
    img.save(out_path)


def _build_diagram_sql_venn(out_path: Path) -> None:
    img, draw = _new_canvas("SQL Join Types Visual Venn Diagram")
    f_hdr = _load_font(28, bold=True)
    f_lbl = _load_font(24, bold=True)

    panels = [
        (320, 260, "INNER JOIN", "intersection"),
        (940, 260, "LEFT JOIN", "left"),
        (320, 530, "RIGHT JOIN", "right"),
        (940, 530, "FULL OUTER JOIN", "full"),
    ]
    for cx, cy, title, mode in panels:
        draw.text((cx - 115, cy - 130), title, fill="#0f172a", font=f_hdr)
        r = 85
        lx, rx = cx - 48, cx + 48
        left_fill = "#93c5fd" if mode in ("left", "full") else "#f1f5f9"
        right_fill = "#93c5fd" if mode in ("right", "full") else "#f1f5f9"
        draw.ellipse([lx - r, cy - r, lx + r, cy + r], fill=left_fill, outline="#1d4ed8", width=4)
        draw.ellipse([rx - r, cy - r, rx + r, cy + r], fill=right_fill, outline="#1d4ed8", width=4)
        # Highlight intersection visually
        draw.ellipse(
            [cx - 38, cy - 72, cx + 38, cy + 72], fill="#3b82f6", outline="#1e3a8a", width=3
        )
        draw.text((lx - 45, cy - 12), "Table A", fill="#0f172a", font=f_lbl)
        draw.text((rx + 5, cy - 12), "Table B", fill="#0f172a", font=f_lbl)
    img.save(out_path)


def _build_diagram_rag_arch(out_path: Path) -> None:
    img, draw = _new_canvas("Hybrid Multimodal RAG Architecture with ChromaDB and CLIP")
    f_box = _load_font(26, bold=True)
    f_sub = _load_font(22)

    boxes = [
        (60, 290, 280, 420, "Lecture PDF", "Text + Diagrams", "#e0f2fe", "#0369a1"),
        (360, 170, 660, 290, "MiniLM Text Encoder", "Dense Chunks", "#dcfce7", "#15803d"),
        (360, 430, 660, 550, "CLIP Vision Encoder", "Slide PNG Embeddings", "#ede9fe", "#7c3aed"),
        (740, 280, 960, 440, "ChromaDB + RRF", "Vector Search", "#fef3c7", "#b45309"),
        (1030, 280, 1240, 440, "Grounded Answer", "[Slide p.N] Cites", "#fee2e2", "#b91c1c"),
    ]
    for x1, y1, x2, y2, title, sub, fill, outline in boxes:
        draw.rounded_rectangle([x1, y1, x2, y2], radius=14, fill=fill, outline=outline, width=4)
        draw.text((x1 + 18, y1 + 26), title, fill="#0f172a", font=f_box)
        draw.text((x1 + 18, y1 + 68), sub, fill="#334155", font=f_sub)

    arrows = [
        ((280, 330), (355, 230)),
        ((280, 380), (355, 480)),
        ((660, 230), (735, 330)),
        ((660, 480), (735, 390)),
        ((960, 360), (1025, 360)),
    ]
    for p1, p2 in arrows:
        draw.line([p1, p2], fill="#0f172a", width=5)
    img.save(out_path)


def build_deck(output_pdf: Path) -> Path:
    """Create the 10-slide sample PDF using Pillow diagrams and Typst."""
    tmp_dir = output_pdf.parent / "_deck_build"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    try:
        _build_diagram_dfa(tmp_dir / "diag_dfa.png")
        _build_diagram_docker_vm(tmp_dir / "diag_docker.png")
        _build_diagram_nn(tmp_dir / "diag_nn.png")
        _build_diagram_sql_venn(tmp_dir / "diag_sql.png")
        _build_diagram_rag_arch(tmp_dir / "diag_rag.png")

        typ_source = r"""
#set page(width: 25.4cm, height: 14.28cm, margin: 1.5cm)
#set text(font: ("Libertinus Serif", "Liberation Serif"), size: 15pt, fill: luma(25))

#let text_slide(title, bullets) = {
  block(width: 100%, fill: rgb("#16324f"), inset: 14pt, radius: 4pt)[
    #text(size: 22pt, weight: "bold", fill: white)[#title]
  ]
  v(14pt)
  for b in bullets {
    [- #b]
    v(6pt)
  }
}

#text_slide(
  "Slide 1 Relational Databases and Indexing",
  (
    [A relational database organises records into tables linked by primary keys and
     foreign keys to enforce referential integrity.],
    [Normalisation removes duplicate columns and update anomalies across tables in
     First, Second and Third Normal Form.],
    [B-tree indexes speed up equality and range lookups from O(n) full table scans
     to O(log n) tree traversals at the cost of extra write maintenance.],
    [Composite indexes should place the most selective equality filter columns
     before range predicates.],
  )
)
#pagebreak()

#text_slide(
  "Slide 2 Row Level Security and Session Authentication",
  (
    [Postgres Row Level Security (RLS) attaches access predicates directly to
     database tables so queries only return rows belonging to the caller's role.],
    [Separating guest policies from organiser policies prevents horizontal
     privilege escalation even when an API route forgets a WHERE filter.],
    [Password storage uses memory-hard key derivation such as scrypt with a unique
     random salt per account rather than fast hashes like SHA-256.],
    [HttpOnly, SameSite session cookies stop client-side JavaScript from reading
     authentication tokens during cross-site scripting attacks.],
  )
)
#pagebreak()

#text_slide(
  "Slide 3 Retrieval-Augmented Generation Fundamentals",
  (
    [Retrieval-Augmented Generation retrieves verified external passages before
     generation so the language model grounds answers in real sources.],
    [Sliding-window chunking splits long documents into overlapping segments so
     ideas straddling a boundary remain intact for embedding.],
    [Cosine similarity compares L2-normalised embedding vectors inside a vector
     database such as ChromaDB to find semantically relevant chunks.],
    [Applying a minimum similarity threshold lets the system refuse unanswered
     questions instead of hallucinating unsupported facts.],
  )
)
#pagebreak()

#text_slide(
  "Slide 4 Automated Testing and CI Deployment Gates",
  (
    [Fast unit tests isolate pure business logic with deterministic inputs, while
     Playwright end-to-end tests verify real browser rendering in Docker.],
    [Pinning CLI and dependency versions inside GitHub Actions prevents silent
     upstream breaking changes during automated checks.],
    [A protected database migration workflow pauses for human reviewer approval
     before applying schema changes to production.],
    [Separating the continuous integration check job from the deploy job
     guarantees broken builds never ship.],
  )
)
#pagebreak()

#text_slide(
  "Slide 5 Algorithmic Complexity and Hash Tables",
  (
    [Binary search halves a sorted array on every comparison, running in O(log n)
     time and O(1) auxiliary space.],
    [Hash tables map keys to array buckets via a hash function, providing O(1)
     average lookup, insertion and deletion.],
    [Hash collisions are resolved either by separate chaining with linked buckets
     or by open addressing with linear probing.],
    [When the load factor exceeds roughly 0.75, resizing and rehashing preserves
     constant-time lookup performance.],
  )
)
#pagebreak()

// Slides 6 to 10 are raster-only diagram slides (simulating real pasted lecture diagrams)
#set page(margin: 0.4cm)
#align(center + horizon)[#image("diag_dfa.png", width: 100%)]
#pagebreak()
#align(center + horizon)[#image("diag_docker.png", width: 100%)]
#pagebreak()
#align(center + horizon)[#image("diag_nn.png", width: 100%)]
#pagebreak()
#align(center + horizon)[#image("diag_sql.png", width: 100%)]
#pagebreak()
#align(center + horizon)[#image("diag_rag.png", width: 100%)]
"""
        typ_file = tmp_dir / "slides.typ"
        typ_file.write_text(typ_source, encoding="utf-8")
        subprocess.run(["typst", "compile", str(typ_file), str(output_pdf)], check=True)
        return output_pdf
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    out = Path(__file__).resolve().parent / "cs_systems_slides.pdf"
    build_deck(out)
    print(f"Built sample deck at {out}")
