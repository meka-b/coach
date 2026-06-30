"""Wrapper around the Mistral SDK. All calls run in a thread pool so they
don't block the FastAPI event loop."""
import asyncio
import json
import os
from typing import Any

from mistralai.client.sdk import Mistral

MISTRAL_API_KEY = os.environ["MISTRAL_API_KEY"]
CHAT_MODEL = "mistral-small-latest"
GEN_MODEL = "mistral-large-latest"
EMBED_MODEL = "mistral-embed"

_client = Mistral(api_key=MISTRAL_API_KEY)


async def embed_texts(texts: list[str]) -> list[list[float]]:
    """Generate embeddings for a list of texts."""
    if not texts:
        return []

    def _call() -> list[list[float]]:
        # Mistral has a token-per-request limit; batch in groups
        all_embeddings: list[list[float]] = []
        batch_size = 32
        for i in range(0, len(texts), batch_size):
            batch = texts[i : i + batch_size]
            response = _client.embeddings.create(model=EMBED_MODEL, inputs=batch)
            for item in response.data:
                all_embeddings.append(item.embedding)
        return all_embeddings

    return await asyncio.to_thread(_call)


async def chat_complete(
    messages: list[dict], model: str = CHAT_MODEL, json_mode: bool = False
) -> str:
    """Run a chat completion and return the assistant text content."""

    def _call() -> str:
        kwargs: dict[str, Any] = {"model": model, "messages": messages}
        if json_mode:
            kwargs["response_format"] = {"type": "json_object"}
        response = _client.chat.complete(**kwargs)
        return response.choices[0].message.content

    return await asyncio.to_thread(_call)


async def chat_complete_json(messages: list[dict], model: str = GEN_MODEL) -> dict:
    """Run a JSON-mode chat completion and return parsed dict."""
    content = await chat_complete(messages, model=model, json_mode=True)
    return json.loads(content)
