import os
import uuid
import subprocess
import json
from datetime import datetime, timezone
from functools import wraps

import jwt
from flask import Flask, request, jsonify, g
from flask_cors import CORS
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy.dialects.postgresql import UUID, JSONB
from faster_whisper import WhisperModel

app = Flask(__name__)
CORS(app)

DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql://transcribe:transcribe_pass@localhost:5432/transcribe_db")
JWT_SECRET = os.environ.get("JWT_SECRET", "change-me-in-production")
UPLOAD_DIR = os.environ.get("UPLOAD_DIR", "/tmp/transcribe")
WHISPER_MODEL = os.environ.get("WHISPER_MODEL", "base")
COMPUTE_TYPE = os.environ.get("COMPUTE_TYPE", "int8")
DEVICE = os.environ.get("DEVICE", "cpu")

app.config["SQLALCHEMY_DATABASE_URI"] = DATABASE_URL
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

db = SQLAlchemy(app)
os.makedirs(UPLOAD_DIR, exist_ok=True)
model = WhisperModel(WHISPER_MODEL, device=DEVICE, compute_type=COMPUTE_TYPE)

ALLOWED_EXTENSIONS = {"mp4", "mkv", "avi", "mov", "webm", "mp3", "wav", "ogg", "flac", "m4a"}


# --- Models ---

class Transcription(db.Model):
    __tablename__ = "transcriptions"

    id = db.Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = db.Column(UUID(as_uuid=True), nullable=False, index=True)
    file_name = db.Column(db.String(500), nullable=False)
    language = db.Column(db.String(10))
    language_probability = db.Column(db.Float)
    duration = db.Column(db.Float)
    full_text = db.Column(db.Text)
    segments = db.Column(JSONB)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    def to_dict(self):
        return {
            "id": str(self.id),
            "user_id": str(self.user_id),
            "file_name": self.file_name,
            "language": self.language,
            "language_probability": self.language_probability,
            "duration": self.duration,
            "text": self.full_text,
            "segments": self.segments or [],
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


with app.app_context():
    db.create_all()


# --- Auth middleware ---

def _extract_user_id(payload):
    """Extract user ID from JWT payload (compatible with Go auth service)."""
    return payload.get("sub") or payload.get("userId")


def require_auth(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        header = request.headers.get("Authorization", "")
        if not header.startswith("Bearer "):
            return jsonify({"error": "Authorization header required"}), 401
        token = header[7:]
        try:
            payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
            user_id = _extract_user_id(payload)
            if not user_id:
                return jsonify({"error": "Invalid token"}), 401
            g.user_id = user_id
        except jwt.ExpiredSignatureError:
            return jsonify({"error": "Token expired"}), 401
        except jwt.InvalidTokenError:
            return jsonify({"error": "Invalid token"}), 401
        return f(*args, **kwargs)
    return decorated


def optional_auth(f):
    """Allow both authenticated and unauthenticated requests."""
    @wraps(f)
    def decorated(*args, **kwargs):
        header = request.headers.get("Authorization", "")
        g.user_id = None
        if header.startswith("Bearer "):
            token = header[7:]
            try:
                payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
                g.user_id = _extract_user_id(payload)
            except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
                pass
        return f(*args, **kwargs)
    return decorated


# --- Helpers ---

def allowed_file(filename: str) -> bool:
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


def extract_audio(video_path: str, audio_path: str):
    subprocess.run(
        ["ffmpeg", "-y", "-i", video_path, "-vn", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", audio_path],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )


# --- Routes ---

@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "service": "transcribe", "model": WHISPER_MODEL, "device": DEVICE})


@app.route("/api/v1/transcriptions/transcribe", methods=["POST"])
@optional_auth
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

        language_param = request.form.get("language", None)
        segments_iter, info = model.transcribe(audio_path, language=language_param)

        results = []
        full_text_parts = []
        for seg in segments_iter:
            results.append({"start": round(seg.start, 2), "end": round(seg.end, 2), "text": seg.text.strip()})
            full_text_parts.append(seg.text.strip())

        full_text = " ".join(full_text_parts)

        response_data = {
            "text": full_text,
            "segments": results,
            "language": info.language,
            "language_probability": round(info.language_probability, 4),
            "duration": round(info.duration, 2),
        }

        if g.user_id:
            record = Transcription(
                user_id=g.user_id,
                file_name=file.filename,
                language=info.language,
                language_probability=round(info.language_probability, 4),
                duration=round(info.duration, 2),
                full_text=full_text,
                segments=results,
            )
            db.session.add(record)
            db.session.commit()
            response_data["id"] = str(record.id)

        return jsonify(response_data)

    except subprocess.CalledProcessError:
        return jsonify({"error": "Failed to extract audio. Is the file a valid media file?"}), 422
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        for path in [input_path, audio_path]:
            if os.path.exists(path):
                os.remove(path)


# Legacy endpoint (backward compatible, no auth required)
@app.route("/transcribe", methods=["POST"])
@optional_auth
def transcribe_legacy():
    return transcribe()


@app.route("/api/v1/transcriptions", methods=["GET"])
@require_auth
def list_transcriptions():
    page = request.args.get("page", 1, type=int)
    per_page = request.args.get("per_page", 20, type=int)
    per_page = min(per_page, 100)

    query = Transcription.query.filter_by(user_id=g.user_id).order_by(Transcription.created_at.desc())
    pagination = query.paginate(page=page, per_page=per_page, error_out=False)

    return jsonify({
        "data": [t.to_dict() for t in pagination.items],
        "total": pagination.total,
        "page": page,
        "per_page": per_page,
        "pages": pagination.pages,
    })


@app.route("/api/v1/transcriptions/<transcription_id>", methods=["GET"])
@require_auth
def get_transcription(transcription_id):
    record = Transcription.query.filter_by(id=transcription_id, user_id=g.user_id).first()
    if not record:
        return jsonify({"error": "Transcription not found"}), 404
    return jsonify(record.to_dict())


@app.route("/api/v1/transcriptions/<transcription_id>", methods=["DELETE"])
@require_auth
def delete_transcription(transcription_id):
    record = Transcription.query.filter_by(id=transcription_id, user_id=g.user_id).first()
    if not record:
        return jsonify({"error": "Transcription not found"}), 404
    db.session.delete(record)
    db.session.commit()
    return jsonify({"message": "Transcription deleted"})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
