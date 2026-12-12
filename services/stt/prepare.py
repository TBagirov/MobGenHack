from pathlib import Path
from huggingface_hub import snapshot_download

if __name__ == "__main__":
    snapshot_download("Systran/faster-whisper-base",
                      local_dir=Path(__file__).parent / "models" / "base",
                      allow_patterns=["config.json", "model.bin", "tokenizer.json", "vocabulary.*"],
                      max_workers=2)
