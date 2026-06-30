"""Voice services: STT (Whisper) + TTS (OpenAI) via Emergent universal key."""
import io
import os

from emergentintegrations.llm.openai import OpenAISpeechToText, OpenAITextToSpeech

EMERGENT_LLM_KEY = os.environ["EMERGENT_LLM_KEY"]

_stt = OpenAISpeechToText(api_key=EMERGENT_LLM_KEY)
_tts = OpenAITextToSpeech(api_key=EMERGENT_LLM_KEY)


async def transcribe_audio(audio_bytes: bytes, filename: str = "audio.webm") -> str:
    """Transcribe audio bytes to Turkish text using Whisper."""
    bio = io.BytesIO(audio_bytes)
    bio.name = filename
    response = await _stt.transcribe(
        file=bio,
        model="whisper-1",
        response_format="json",
        language="tr",
    )
    return response.text


async def synthesize_speech(text: str, voice: str = "nova") -> bytes:
    """Generate mp3 bytes for text using OpenAI TTS."""
    # Hard cap at 4096 chars per playbook
    if len(text) > 4000:
        text = text[:4000]
    return await _tts.generate_speech(
        text=text,
        model="tts-1",
        voice=voice,
        response_format="mp3",
    )
