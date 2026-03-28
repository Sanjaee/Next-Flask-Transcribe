import { useState, useRef, useCallback } from "react";
import Head from "next/head";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  Upload,
  FileVideo,
  FileAudio,
  Loader2,
  Copy,
  Check,
  Clock,
  Globe,
  Trash2,
  X,
} from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

const ALLOWED_TYPES = [
  "video/mp4",
  "video/x-matroska",
  "video/avi",
  "video/quicktime",
  "video/webm",
  "audio/mpeg",
  "audio/wav",
  "audio/ogg",
  "audio/flac",
  "audio/x-m4a",
  "audio/mp4",
];

const ALLOWED_EXTENSIONS = [
  ".mp4", ".mkv", ".avi", ".mov", ".webm",
  ".mp3", ".wav", ".ogg", ".flac", ".m4a",
];

interface Segment {
  start: number;
  end: number;
  text: string;
}

interface TranscribeResult {
  text: string;
  segments: Segment[];
  language: string;
  language_probability: number;
  duration: number;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isAllowedFile(file: File): boolean {
  if (ALLOWED_TYPES.includes(file.type)) return true;
  const ext = "." + file.name.split(".").pop()?.toLowerCase();
  return ALLOWED_EXTENSIONS.includes(ext);
}

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [language, setLanguage] = useState("auto");
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<TranscribeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback((f: File) => {
    if (!isAllowedFile(f)) {
      setError(`Format tidak didukung. Gunakan: ${ALLOWED_EXTENSIONS.join(", ")}`);
      return;
    }
    setFile(f);
    setResult(null);
    setError(null);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const f = e.dataTransfer.files[0];
      if (f) handleFile(f);
    },
    [handleFile]
  );

  const handleTranscribe = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setProgress(0);

    const formData = new FormData();
    formData.append("file", file);
    if (language !== "auto") {
      formData.append("language", language);
    }

    try {
      const xhr = new XMLHttpRequest();

      xhr.upload.addEventListener("progress", (e) => {
        if (e.lengthComputable) {
          setProgress(Math.round((e.loaded / e.total) * 100));
        }
      });

      const response = await new Promise<TranscribeResult>((resolve, reject) => {
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(JSON.parse(xhr.responseText));
          } else {
            const data = JSON.parse(xhr.responseText);
            reject(new Error(data.error || `Server error: ${xhr.status}`));
          }
        };
        xhr.onerror = () => reject(new Error("Gagal terhubung ke server. Pastikan backend berjalan."));
        xhr.open("POST", `${API_URL}/transcribe`);
        xhr.send(formData);
      });

      setResult(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
      setProgress(0);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleReset = () => {
    setFile(null);
    setResult(null);
    setError(null);
    setProgress(0);
    if (inputRef.current) inputRef.current.value = "";
  };

  const isVideo = file?.type.startsWith("video") || false;

  return (
    <>
      <Head>
        <title>Transcribe - Speech to Text</title>
        <meta name="description" content="Convert video & audio to text locally using AI" />
      </Head>

      <div className="min-h-screen bg-gradient-to-b from-background to-muted/30">
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-20">
          {/* Header */}
          <div className="mb-10 text-center">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border bg-background px-4 py-1.5 text-sm text-muted-foreground shadow-sm">
              <Globe className="size-3.5" />
              100% Lokal &middot; Tanpa API Eksternal
            </div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Video & Audio ke Teks
            </h1>
            <p className="mt-2 text-muted-foreground">
              Upload file, pilih bahasa, dapatkan transkrip dalam hitungan detik.
            </p>
          </div>

          {/* Upload Card */}
          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="text-lg">Upload File</CardTitle>
              <CardDescription>
                Drag & drop atau klik untuk memilih file video/audio
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => inputRef.current?.click()}
                className={`relative flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 transition-all ${
                  isDragging
                    ? "border-primary bg-primary/5"
                    : file
                      ? "border-primary/40 bg-primary/5"
                      : "border-muted-foreground/25 hover:border-primary/50 hover:bg-muted/50"
                }`}
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept={ALLOWED_EXTENSIONS.join(",")}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFile(f);
                  }}
                />

                {file ? (
                  <div className="flex w-full items-center gap-4">
                    <div className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                      {isVideo ? (
                        <FileVideo className="size-6 text-primary" />
                      ) : (
                        <FileAudio className="size-6 text-primary" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{file.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatFileSize(file.size)} &middot; {isVideo ? "Video" : "Audio"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleReset();
                      }}
                      className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="mb-3 flex size-14 items-center justify-center rounded-full bg-muted">
                      <Upload className="size-6 text-muted-foreground" />
                    </div>
                    <p className="text-sm font-medium">
                      Klik atau drag file ke sini
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      MP4, MKV, AVI, MOV, WebM, MP3, WAV, OGG, FLAC, M4A
                    </p>
                  </>
                )}
              </div>

              {/* Language + Submit */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1 space-y-1.5">
                  <label className="text-sm font-medium">Bahasa</label>
                  <Select value={language} onValueChange={setLanguage}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Deteksi otomatis" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">Deteksi Otomatis</SelectItem>
                      <SelectItem value="id">Bahasa Indonesia</SelectItem>
                      <SelectItem value="en">English</SelectItem>
                      <SelectItem value="ja">Japanese</SelectItem>
                      <SelectItem value="ko">Korean</SelectItem>
                      <SelectItem value="zh">Chinese</SelectItem>
                      <SelectItem value="ar">Arabic</SelectItem>
                      <SelectItem value="ms">Malay</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <Button
                  size="lg"
                  className="w-full sm:w-auto"
                  disabled={!file || loading}
                  onClick={handleTranscribe}
                >
                  {loading ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      {progress > 0 && progress < 100
                        ? `Uploading ${progress}%`
                        : "Memproses..."}
                    </>
                  ) : (
                    "Transkrip Sekarang"
                  )}
                </Button>
              </div>

              {/* Progress bar */}
              {loading && (
                <div className="space-y-2">
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-300"
                      style={{
                        width: progress > 0 && progress < 100 ? `${progress}%` : "100%",
                        animation:
                          progress === 0 || progress >= 100
                            ? "pulse 2s ease-in-out infinite"
                            : "none",
                      }}
                    />
                  </div>
                  <p className="text-center text-xs text-muted-foreground">
                    {progress > 0 && progress < 100
                      ? "Mengunggah file..."
                      : "Sedang mentranskrip audio, ini bisa memakan waktu..."}
                  </p>
                </div>
              )}

              {/* Error */}
              {error && (
                <div className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
                  <X className="mt-0.5 size-4 shrink-0 text-destructive" />
                  <div>
                    <p className="text-sm font-medium text-destructive">Error</p>
                    <p className="mt-0.5 text-sm text-destructive/80">{error}</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Result Card */}
          {result && (
            <Card>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div>
                    <CardTitle className="text-lg">Hasil Transkrip</CardTitle>
                    <CardDescription className="mt-1 flex flex-wrap items-center gap-2">
                      <Badge variant="secondary" className="gap-1">
                        <Globe className="size-3" />
                        {result.language.toUpperCase()} ({(result.language_probability * 100).toFixed(1)}%)
                      </Badge>
                      <Badge variant="secondary" className="gap-1">
                        <Clock className="size-3" />
                        {formatTime(result.duration)}
                      </Badge>
                      <Badge variant="secondary">
                        {result.segments.length} segmen
                      </Badge>
                    </CardDescription>
                  </div>
                  <div className="flex gap-1.5">
                    <Button variant="outline" size="sm" onClick={handleCopy}>
                      {copied ? (
                        <Check className="size-3.5 text-green-500" />
                      ) : (
                        <Copy className="size-3.5" />
                      )}
                      {copied ? "Tersalin!" : "Salin"}
                    </Button>
                    <Button variant="outline" size="sm" onClick={handleReset}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                {/* Full Text */}
                <div className="rounded-lg bg-muted/50 p-4">
                  <p className="whitespace-pre-wrap text-sm leading-relaxed">
                    {result.text}
                  </p>
                </div>

                {/* Segments Timeline */}
                {result.segments.length > 0 && (
                  <div>
                    <p className="mb-3 text-sm font-medium text-muted-foreground">
                      Timestamp per segmen
                    </p>
                    <div className="max-h-80 space-y-1 overflow-y-auto rounded-lg border">
                      {result.segments.map((seg, i) => (
                        <div
                          key={i}
                          className="flex gap-3 border-b px-4 py-2.5 last:border-b-0 hover:bg-muted/40"
                        >
                          <span className="shrink-0 pt-px font-mono text-xs text-primary">
                            {formatTime(seg.start)}
                          </span>
                          <span className="text-sm">{seg.text}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Footer */}
          <p className="mt-8 text-center text-xs text-muted-foreground">
            Powered by faster-whisper &middot; FFmpeg &middot; Flask
          </p>
        </div>
      </div>
    </>
  );
}
