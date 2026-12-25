"""Hugging Face and PyTorch embedders for text chunks and slide images."""

from __future__ import annotations

from pathlib import Path
from typing import Protocol

import numpy as np
from PIL import Image

DEFAULT_TEXT_MODEL = "sentence-transformers/all-MiniLM-L6-v2"
DEFAULT_VISION_MODEL = "openai/clip-vit-base-patch32"


class TextEncoder(Protocol):
    """Protocol for any text embedding model."""

    def encode_texts(self, texts: list[str]) -> list[list[float]]:
        """Encode a batch of strings into L2-normalised float vectors."""


class VisionTextEncoder(Protocol):
    """Protocol for any shared image-text multimodal embedding model."""

    def encode_images(self, image_paths: list[Path]) -> list[list[float]]:
        """Encode slide images into L2-normalised float vectors."""

    def encode_query(self, query: str) -> list[float]:
        """Encode a text query into the same visual-semantic vector space."""


def _l2_normalise(matrix: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(matrix, axis=-1, keepdims=True)
    norms = np.where(norms == 0.0, 1.0, norms)
    return matrix / norms


class SentenceTransformerEmbedder:
    """Dense text embedder backed by Sentence-Transformers on PyTorch."""

    def __init__(self, model_name: str = DEFAULT_TEXT_MODEL, device: str = "cpu") -> None:
        from sentence_transformers import SentenceTransformer

        self.model_name = model_name
        self._model = SentenceTransformer(model_name, device=device)

    def encode_texts(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        vectors = self._model.encode(
            texts,
            normalize_embeddings=True,
            show_progress_bar=False,
        )
        return np.asarray(vectors, dtype=np.float32).tolist()


class ClipMultimodalEmbedder:
    """Shared image-and-text embedder using Hugging Face CLIP on PyTorch."""

    def __init__(self, model_name: str = DEFAULT_VISION_MODEL, device: str = "cpu") -> None:
        import torch
        from transformers import CLIPModel, CLIPProcessor

        self.model_name = model_name
        self.device = device
        self._torch = torch
        self._processor = CLIPProcessor.from_pretrained(model_name)
        self._model = CLIPModel.from_pretrained(model_name).to(device)
        self._model.eval()

    def _to_tensor(self, output: object) -> np.ndarray:
        if hasattr(output, "pooler_output"):
            tensor = output.pooler_output
        else:
            tensor = output
        return tensor.detach().cpu().numpy().astype(np.float32)

    def encode_images(self, image_paths: list[Path]) -> list[list[float]]:
        if not image_paths:
            return []
        images = [Image.open(path).convert("RGB") for path in image_paths]
        try:
            inputs = self._processor(images=images, return_tensors="pt").to(self.device)
            with self._torch.no_grad():
                raw = self._model.get_image_features(**inputs)
            normalised = _l2_normalise(self._to_tensor(raw))
            return normalised.tolist()
        finally:
            for img in images:
                img.close()

    def encode_query(self, query: str) -> list[float]:
        inputs = self._processor(
            text=[query],
            return_tensors="pt",
            padding=True,
            truncation=True,
        ).to(self.device)
        with self._torch.no_grad():
            raw = self._model.get_text_features(**inputs)
        normalised = _l2_normalise(self._to_tensor(raw))
        return normalised[0].tolist()
