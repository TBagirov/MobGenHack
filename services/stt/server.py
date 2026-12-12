"""Local-only, short Russian voice notes. Audio is never written to disk."""
import asyncio
from contextlib import asynccontextmanager
from io import BytesIO
from pathlib import Path

import av
import numpy as np
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from faster_whisper import WhisperModel

RATE = 16000
FORMATS = {"audio/webm": "matroska", "audio/mp4": "mov", "audio/ogg": "ogg"}
MAX_BYTES = 2 * 1024 * 1024


class AudioError(Exception):
    def __init__(self, status, code):
        self.status = status
        self.code = code


def decode(raw, kind):
    if kind not in FORMATS or not raw:
        raise AudioError(415, "BAD_AUDIO")
    samples = []
    count = 0
    try:
        with av.open(BytesIO(raw), format=FORMATS[kind], options={"protocol_whitelist": "pipe"}) as media:
            if len(media.streams.audio) != 1 or media.streams.video:
                raise AudioError(415, "BAD_AUDIO")
            converter = av.AudioResampler(format="flt", layout="mono", rate=RATE)
            for original in media.decode(audio=0):
                original.pts = None
                for frame in converter.resample(original):
                    count += frame.samples
                    if count > 10 * RATE:
                        raise AudioError(413, "TOO_LARGE")
                    samples.append(frame.to_ndarray().reshape(-1))
    except (av.error.FFmpegError, ValueError, EOFError) as error:
        raise AudioError(415, "BAD_AUDIO") from error
    if count < RATE // 5:
        raise AudioError(422, "NO_SPEECH")
    audio = np.concatenate(samples)
    if not np.isfinite(audio).all() or np.max(np.abs(audio)) < 0.003:
        raise AudioError(422, "NO_SPEECH")
    return audio


def transcribe(model, body, kind):
    audio = decode(body, kind)
    segments, _ = model.transcribe(
        audio, language="ru", vad_filter=True, beam_size=4,
        initial_prompt=("Сказочные игры. Лисёнок, робот, сова, кот. Ищет, строит, помогает, спасает. "
                        "Облака, океан, лес, космос. Колокол, маяк, жемчужина, карта, совёнок."),
        condition_on_previous_text=False, max_new_tokens=80,
        vad_parameters={"min_silence_duration_ms": 400},
    )
    text = " ".join(s.text.strip() for s in segments if s.no_speech_prob < 0.65).strip()
    if not 3 <= len(text) <= 160:
        raise AudioError(422, "NO_SPEECH")
    return {"text": text}


@asynccontextmanager
async def lifespan(app):
    app.state.model = WhisperModel(
        str(Path(__file__).parent / "models" / "base"),
        device="cpu", compute_type="int8", cpu_threads=4, local_files_only=True,
    )
    app.state.busy = False
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.get("/health")
async def health():
    return {"ready": True, "busy": app.state.busy}


@app.post("/transcribe")
async def speech(request: Request):
    kind = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if app.state.busy:
        return JSONResponse({"code": "VOICE_DOWN"}, 503)
    app.state.busy = True
    try:
        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > MAX_BYTES:
                raise AudioError(413, "TOO_LARGE")
            body.extend(chunk)
        return await asyncio.to_thread(transcribe, app.state.model, body, kind)
    except AudioError as error:
        return JSONResponse({"code": error.code}, error.status)
    except Exception:
        return JSONResponse({"code": "VOICE_DOWN"}, 503)
    finally:
        app.state.busy = False


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8100, access_log=False)
