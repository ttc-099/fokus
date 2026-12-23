# Multimodal slide search for FOKUS

A companion package that finds the lecture slide a study question is about, including slides that are pure diagrams with no selectable text. It exists to try computer vision, vector search and retrieval evaluation inside FOKUS, where a module's guide is text only today.

FOKUS writes a study guide per module from Wikipedia research. Real courses also come with slide decks, and many of those slides are diagrams, architecture drawings and plots that text extraction turns into nothing. This package reads every page two ways and lets the two rankings vote.

## How it works

1. **Ingest.** `pypdf` pulls the selectable text of each page and splits it into overlapping chunks of about 450 characters with an 80 character overlap. `pypdfium2` renders the same page to a PNG at 150 dpi, so a diagram page still has a picture even with zero text.
2. **Embed.** `sentence-transformers/all-MiniLM-L6-v2` turns each text chunk into a 384 dimension vector. `openai/clip-vit-base-patch32` maps every slide picture and the question itself into one shared 512 dimension space, so a question can be compared directly with a drawing.
3. **Store.** ChromaDB keeps the two collections on disk with cosine similarity, `slide_text_chunks` and `slide_images`. A page split into several chunks keeps only its best chunk when queried.
4. **Retrieve.** The text channel and the vision channel each return their ten best pages. Two fusions combine them. Reciprocal Rank Fusion (RRF) works on ranks alone. The z-score fusion first drops hits below an absolute similarity floor, then rescales each channel to a bounded range so five text hits and ten vision hits weigh the same, then rewards pages both channels found.
5. **Answer.** The top slides are cited as `[Slide p.N]`. With a `GROQ_API_KEY` a model writes a short answer from the excerpts only. Without a key the excerpts are returned as they are. A top score under the threshold is refused instead of guessed at.
6. **Evaluate.** A 20-question set with labelled page numbers measures Recall@1, Recall@3 and MRR for each mode, overall and split by text slides and diagram slides.

## Quickstart

```bash
cd multimodal_rag
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"

# index the sample deck (downloads MiniLM, about 90 MB, and CLIP, about 600 MB, on first use)
fokus-rag index sample_data/cs_systems_slides.pdf

# ask with the fused z-score mode, or with --mode text / --mode vision
fokus-rag ask "Why should passwords use scrypt and cookies use HttpOnly?"

# rerun the benchmark and write the results file
fokus-rag eval --pdf sample_data/cs_systems_slides.pdf \
  --questions sample_data/eval_questions.json \
  --out-json sample_data/benchmark_results.json

pytest
ruff check .
ruff format --check .
```

The unit tests use a tiny keyword encoder, so they run without torch, the Hugging Face weights or a network connection. GitHub Actions runs the same ruff and pytest steps on every pull request that touches this folder.

## Benchmark

The sample deck is ten slides, five with selectable text and five raster-only diagrams (a DFA, Docker against virtual machines, a neural network, SQL join Venn diagrams and this pipeline). Each of the 20 questions names its slide. Recall@1 is the share of questions whose right slide is ranked first, Recall@3 the share with the right slide in the top three, and MRR the average of one over the rank of the right slide, counting zero when it is outside the top three.

The numbers come from a CPU-only run of `fokus-rag eval` on the committed PDF and are saved in `sample_data/benchmark_results.json`.

| Mode | Recall@1 | Recall@3 | MRR | Text slides Recall@1 | Diagram slides Recall@1 |
|---|---|---|---|---|---|
| Text only, MiniLM | 0.500 | 0.500 | 0.500 | 1.000 | 0.000 |
| Vision only, CLIP | 0.800 | 0.900 | 0.842 | 0.600 | 1.000 |
| Hybrid, RRF | 0.650 | 1.000 | 0.825 | 0.900 | 0.400 |
| Hybrid, z-score with floors | **0.900** | 0.900 | **0.900** | 0.800 | 1.000 |

### What the numbers say

- Text alone is perfect on text slides and blind on diagrams, which is the gap this package exists to close.
- CLIP alone is the strongest single channel. It finds every diagram at rank 1 and misses the four text slides whose wording is abstract.
- RRF puts the right slide in the top 3 every time but loses at rank 1. For diagram questions the text channel confidently ranks an unrelated text slide first, and rank fusion believes it.
- The z-score fusion only wins after the text channel is gated at 0.40 cosine. Without that floor it scores 0.650 at Recall@1, level with RRF, because a weak text hit among weaker ones forms a sharp peak inside its own channel. Sweeping the floor over this set gives 0.650 at 0.25, 0.750 at 0.30, and 0.900 at 0.35, 0.40 and 0.45, so 0.40 sits on a plateau. The cost is two text questions whose best text match is 0.31 and 0.39, which now fall below the floor.

The floor was chosen on this same 20-question set, so the hybrid figure is a demonstration of the method, not a general result. A larger deck with more text-heavy slides is where the text channel should start paying for itself.

## Layout

- `src/fokus_rag/ingest.py` text chunks and page images
- `src/fokus_rag/embedders.py` the MiniLM and CLIP encoders behind two small protocols, so tests can swap in a toy encoder
- `src/fokus_rag/store.py` the ChromaDB collections and the four query modes
- `src/fokus_rag/retrieve.py` RRF and the bounded z-score fusion
- `src/fokus_rag/answer.py` cited answers, refusal and the optional model call
- `src/fokus_rag/eval.py` the benchmark metrics
- `src/fokus_rag/cli.py` the `fokus-rag` command
- `sample_data/` the deck, its generator, the questions and the results file
- `tests/` the unit tests

## Limits

- Ten slides and twenty questions are small. The metrics move by 0.05 per question, so compare modes on the same deck and do not quote them as general accuracy.
- The sample deck is generated by `sample_data/build_sample_deck.py` with Pillow. Rebuilding it on another machine can pick a different font and shift the numbers, so the committed PDF is the one the table was measured on.
- Latency in the results file depends on the machine and is not reported here.
- Diagram questions in the set describe the picture in words, which suits CLIP. Questions that name a concept without describing the drawing are the next thing to measure.
