import os
import uuid
import subprocess
from flask import Flask, request, jsonify
from flask_cors import CORS
from faster_whisper import WhisperModel

app = Flask(__name__)
CORS(app)

UPLOAD_DIR = os.environ.get("UPLOAD_DIR", "/tmp/transcribe")
WHISPER_MODEL = os.environ.get("WHISPER_MODEL", "base")
COMPUTE_TYPE = os.environ.get("COMPUTE_TYPE", "int8")
DEVICE = os.environ.get("DEVICE", "cpu")

os.makedirs(UPLOAD_DIR, exist_ok=True)

model = WhisperModel(WHISPER_MODEL, device=DEVICE, compute_type=COMPUTE_TYPE)

ALLOWED_EXTENSIONS = {"mp4", "mkv", "avi", "mov", "webm", "mp3", "wav", "ogg", "flac", "m4a"}


def allowed_file(filename: str) -> bool:
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


def extract_audio(video_path: str, audio_path: str):
    """Extract mono 16kHz WAV audio from any media file using ffmpeg."""
    subprocess.run(
        [
            "ffmpeg", "-y",
            "-i", video_path,
            "-vn",
            "-ar", "16000",
            "-ac", "1",
            "-c:a", "pcm_s16le",
            audio_path,
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "model": WHISPER_MODEL, "device": DEVICE})


@app.route("/transcribe", methods=["POST"])
def transcribe():
    if "file" not in request.files:
        return jsonify({"error": "No file provided"}), 400

    file = request.files["file"]
    if not file.filename or not allowed_file(file.filename):
        return jsonify({"error": f"Unsupported file type. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}"}), 400

    job_id = uuid.uuid4().hex
    ext = file.filename.rsplit(".", 1)[1].lower()
    input_path = os.path.join(UPLOAD_DIR, f"{job_id}.{ext}")
    audio_path = os.path.join(UPLOAD_DIR, f"{job_id}.wav")

    try:
        file.save(input_path)

        if ext != "wav":
            extract_audio(input_path, audio_path)
        else:
            audio_path = input_path

        language = request.form.get("language", None)
        segments, info = model.transcribe(audio_path, language=language)

        results = []
        full_text = []
        for seg in segments:
            results.append({
                "start": round(seg.start, 2),
                "end": round(seg.end, 2),
                "text": seg.text.strip(),
            })
            full_text.append(seg.text.strip())

        return jsonify({
            "text": " ".join(full_text),
            "segments": results,
            "language": info.language,
            "language_probability": round(info.language_probability, 4),
            "duration": round(info.duration, 2),
        })

    except subprocess.CalledProcessError:
        return jsonify({"error": "Failed to extract audio. Is the file a valid media file?"}), 422
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        for path in [input_path, audio_path]:
            if os.path.exists(path):
                os.remove(path)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
