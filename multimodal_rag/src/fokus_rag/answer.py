"""Grounded study answer generation with similarity threshold gating and slide citations."""

from __future__ import annotations

import json
import os
import urllib.request
from dataclasses import dataclass

from fokus_rag.retrieve import RetrievalHit


@dataclass(frozen=True)
class GroundedAnswer:
    """Study response grounded in retrieved slides with explicit refusal tracking."""

    query: str
    answer: str
    citations: list[str]
    refused: bool
    hits: list[RetrievalHit]


def _call_groq(prompt: str, api_key: str, model: str = "llama-3.1-8b-instant") -> str:
    body = json.dumps(
        {
            "model": model,
            "temperature": 0.2,
            "max_tokens": 350,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "You are a concise study tutor. Answer strictly from the provided lecture "
                        "slide excerpts and cite every claim with [Slide p.N]. If the slides do "
                        "not contain the answer, say so clearly."
                    ),
                },
                {"role": "user", "content": prompt},
            ],
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        "https://api.groq.com/openai/v1/chat/completions",
        data=body,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "User-Agent": "fokus-multimodal-rag/0.1",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    return str(data["choices"][0]["message"]["content"]).strip()


def generate_grounded_answer(
    query: str,
    hits: list[RetrievalHit],
    *,
    min_score: float = 0.01,
    groq_api_key: str | None = None,
) -> GroundedAnswer:
    """Build a citation-grounded study answer or refuse when evidence is too weak."""
    if not hits or hits[0].score < min_score:
        return GroundedAnswer(
            query=query,
            answer=(
                "No uploaded lecture slide matched this question strongly enough. "
                "Upload the relevant deck or narrow the question to a covered topic."
            ),
            citations=[],
            refused=True,
            hits=hits,
        )

    citations = [f"[Slide p.{hit.page_number}]" for hit in hits]
    context_lines = [
        f"[Slide p.{hit.page_number} via {hit.channel}] {hit.text_snippet}" for hit in hits
    ]
    key = groq_api_key or os.environ.get("GROQ_API_KEY")

    if key:
        prompt = f"Question: {query}\n\nRetrieved slides:\n" + "\n".join(context_lines)
        answer_text = _call_groq(prompt, api_key=key)
    else:
        summary_parts = [
            f"Slide p.{hit.page_number} ({hit.channel}) covers {hit.text_snippet}" for hit in hits
        ]
        answer_text = " ".join(summary_parts)

    return GroundedAnswer(
        query=query,
        answer=answer_text,
        citations=citations,
        refused=False,
        hits=hits,
    )
