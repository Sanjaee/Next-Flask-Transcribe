import { useState, useRef, useCallback, useEffect } from "react";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";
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
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import Navbar from "@/components/general/Navbar";
import { useSession } from "next-auth/react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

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

type Phase = "idle" | "uploading" | "extracting" | "transcribing" | "finalizing";

const PHASE_CONFIG: Record<Exclude<Phase, "idle">, {
  label: string;
  color: string;
  barColor: string;
  textColor: string;
}> = {
  uploading:    { label: "Mengunggah file",        color: "bg-blue-500",   barColor: "bg-blue-100 dark:bg-blue-950",     textColor: "text-blue-600 dark:text-blue-400" },
  extracting:   { label: "Mengekstrak audio",      color: "bg-amber-500",  barColor: "bg-amber-100 dark:bg-amber-950",   textColor: "text-amber-600 dark:text-amber-400" },
  transcribing: { label: "Mentranskrip",           color: "bg-emerald-500",barColor: "bg-emerald-100 dark:bg-emerald-950",textColor: "text-emerald-600 dark:text-emerald-400" },
  finalizing:   { label: "Menyelesaikan",          color: "bg-violet-500", barColor: "bg-violet-100 dark:bg-violet-950",  textColor: "text-violet-600 dark:text-violet-400" },
};

export default function Home() {
  const { data: session } = useSession();
  const [file, setFile] = useState<File | null>(null);
  const [language, setLanguage] = useState("auto");
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<TranscribeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [showReloadDialog, setShowReloadDialog] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const loadingRef = useRef(false);
  const startTimeRef = useRef(0);
  const estimateIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  loadingRef.current = loading;

  const estimateTotalSeconds = useCallback((fileSize: number) => {
    const sizeMB = fileSize / (1024 * 1024);
    const uploadSec = Math.max(2, sizeMB * 1.5);
    const extractSec = Math.max(3, sizeMB * 2);
    const transcribeSec = Math.max(10, sizeMB * 15);
    return { uploadSec, extractSec, transcribeSec, total: uploadSec + extractSec + transcribeSec + 2 };
  }, []);

  const startEstimation = useCallback((fileSize: number) => {
    const est = estimateTotalSeconds(fileSize);
    startTimeRef.current = Date.now();

    if (estimateIntervalRef.current) clearInterval(estimateIntervalRef.current);

    estimateIntervalRef.current = setInterval(() => {
      const elapsedSec = (Date.now() - startTimeRef.current) / 1000;
      setElapsed(Math.floor(elapsedSec));

      if (elapsedSec < est.uploadSec) {
        setPhase("uploading");
      } else if (elapsedSec < est.uploadSec + est.extractSec) {
        setPhase("extracting");
        const phaseProgress = (elapsedSec - est.uploadSec) / est.extractSec;
        setProgress(30 + Math.round(phaseProgress * 20));
      } else if (elapsedSec < est.uploadSec + est.extractSec + est.transcribeSec) {
        setPhase("transcribing");
        const phaseProgress = (elapsedSec - est.uploadSec - est.extractSec) / est.transcribeSec;
        const eased = 1 - Math.pow(1 - phaseProgress, 2);
        setProgress(50 + Math.round(eased * 42));
      } else {
        setPhase("finalizing");
        setProgress(Math.min(95, 92 + Math.floor(elapsedSec - est.total)));
      }
    }, 500);
  }, [estimateTotalSeconds]);

  const stopEstimation = useCallback(() => {
    if (estimateIntervalRef.current) {
      clearInterval(estimateIntervalRef.current);
      estimateIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!loadingRef.current) return;
      const isRefresh =
        e.key === "F5" ||
        (e.ctrlKey && e.key === "r") ||
        (e.metaKey && e.key === "r");
      if (isRefresh) {
        e.preventDefault();
        setShowReloadDialog(true);
      }
    };

    const handlePopState = () => {
      if (loadingRef.current) {
        history.pushState(null, "", window.location.href);
        setShowReloadDialog(true);
      }
    };

    if (loading) {
      history.pushState(null, "", window.location.href);
    }

    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("popstate", handlePopState);
    };
  }, [loading]);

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
    setPhase("uploading");
    setElapsed(0);

    startEstimation(file.size);

    const formData = new FormData();
    formData.append("file", file);
    if (language !== "auto") {
      formData.append("language", language);
    }

    try {
      const xhr = new XMLHttpRequest();

      xhr.upload.addEventListener("progress", (e) => {
        if (e.lengthComputable) {
          const uploadPct = Math.round((e.loaded / e.total) * 100);
          setProgress(Math.round(uploadPct * 0.3));
          setPhase("uploading");
        }
      });

      xhr.upload.addEventListener("load", () => {
        setProgress(30);
        setPhase("extracting");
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
        if (session?.accessToken) {
          xhr.setRequestHeader("Authorization", `Bearer ${session.accessToken}`);
        }
        xhr.send(formData);
      });

      stopEstimation();
      setPhase("finalizing");
      setProgress(100);
      setResult(response);
      toast({
        title: "Transkrip selesai",
        description: `${response.segments.length} segmen, durasi ${formatTime(response.duration)}`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Terjadi kesalahan";
      setError(msg);
      toast({
        variant: "destructive",
        title: "Gagal mentranskrip",
        description: msg,
      });
    } finally {
      stopEstimation();
      setLoading(false);
      setProgress(0);
      setPhase("idle");
      setElapsed(0);
    }
  };

  const [copiedSegment, setCopiedSegment] = useState<number | null>(null);

  const handleCopy = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast({ title: "Teks tersalin", description: "Seluruh teks transkrip disalin ke clipboard" });
  };

  const handleCopySegment = async (seg: Segment, index: number) => {
    const text = `[${formatTime(seg.start)}] ${seg.text}`;
    await navigator.clipboard.writeText(text);
    setCopiedSegment(index);
    setTimeout(() => setCopiedSegment(null), 2000);
    toast({ title: "Segmen tersalin", description: seg.text.slice(0, 60) + (seg.text.length > 60 ? "..." : "") });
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
      <Navbar />
      <div className="min-h-screen bg-gradient-to-b from-background to-muted/30">
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-20">
          {/* Header */}
          <div className="mb-10 text-center">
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
                      Memproses...
                    </>
                  ) : (
                    "Transkrip Sekarang"
                  )}
                </Button>
              </div>

              {/* Progress bar */}
              {loading && phase !== "idle" && (
                <div className="space-y-3">
                  {/* Percentage + Phase label */}
                  <div className="flex items-center justify-between">
                    <span className={`text-sm font-semibold ${PHASE_CONFIG[phase].textColor}`}>
                      {progress}%
                    </span>
                  
                  </div>

                  {/* Bar */}
                  <div className={`h-2.5 overflow-hidden rounded-full ${PHASE_CONFIG[phase].barColor} transition-colors duration-500`}>
                    <div
                      className={`h-full rounded-full transition-all duration-500 ease-out ${PHASE_CONFIG[phase].color}`}
                      style={{ width: `${Math.max(progress, 2)}%` }}
                    />
                  </div>

                  {/* Phase steps */}
                  <div className="flex items-center justify-between text-[11px]">
                    {(["uploading", "extracting", "transcribing", "finalizing"] as const).map((p) => {
                      const phases: Phase[] = ["uploading", "extracting", "transcribing", "finalizing"];
                      const currentIdx = phases.indexOf(phase);
                      const thisIdx = phases.indexOf(p);
                      const isDone = thisIdx < currentIdx;
                      const isCurrent = thisIdx === currentIdx;
                      return (
                        <span
                          key={p}
                          className={
                            isCurrent
                              ? `font-semibold ${PHASE_CONFIG[p].textColor}`
                              : isDone
                                ? "text-muted-foreground line-through"
                                : "text-muted-foreground/50"
                          }
                        >
                          {PHASE_CONFIG[p].label}
                        </span>
                      );
                    })}
                  </div>

                  {/* Elapsed time */}
                  <p className="text-center text-xs text-muted-foreground">
                    Waktu berjalan: {formatTime(elapsed)}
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
                    <Button variant="outline" size="sm" onClick={() => setShowDeleteDialog(true)}>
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
                        <button
                          key={i}
                          type="button"
                          onClick={() => handleCopySegment(seg, i)}
                          className="flex w-full items-center gap-3 border-b px-4 py-2.5 text-left transition-colors last:border-b-0 hover:bg-muted/40"
                        >
                          <span className="shrink-0 pt-px font-mono text-xs text-primary">
                            {formatTime(seg.start)}
                          </span>
                          <span className="min-w-0 flex-1 text-sm">{seg.text}</span>
                          <span className="shrink-0 text-muted-foreground/50 transition-colors group-hover:text-muted-foreground">
                            {copiedSegment === i ? (
                              <Check className="size-3.5 text-green-500" />
                            ) : (
                              <Copy className="size-3.5" />
                            )}
                          </span>
                        </button>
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

      {/* Delete Confirmation Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-destructive/10">
              <Trash2 className="size-6 text-destructive" />
            </div>
            <DialogTitle className="text-center">
              Hapus Hasil Transkrip?
            </DialogTitle>
            <DialogDescription className="text-center">
              Hasil transkrip akan dihapus dan tidak bisa dikembalikan. Pastikan kamu sudah menyalin teks yang diperlukan.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex gap-2 sm:flex-row">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => setShowDeleteDialog(false)}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              onClick={() => {
                handleReset();
                setShowDeleteDialog(false);
                toast({ title: "Hasil dihapus", description: "Transkrip berhasil dihapus" });
              }}
            >
              <Trash2 className="size-4" />
              Hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reload Confirmation Dialog */}
      <Dialog open={showReloadDialog} onOpenChange={setShowReloadDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/30">
              <AlertTriangle className="size-6 text-amber-600 dark:text-amber-400" />
            </div>
            <DialogTitle className="text-center">
              Transkrip Sedang Berjalan
            </DialogTitle>
            <DialogDescription className="text-center">
              Proses transkrip belum selesai. Jika kamu reload halaman, proses akan hilang dan harus diulang dari awal.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex gap-2 sm:flex-row">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => setShowReloadDialog(false)}
            >
              <Loader2 className="size-4 animate-spin" />
              Lanjutkan Proses
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              onClick={() => window.location.reload()}
            >
              <RefreshCw className="size-4" />
              Reload Halaman
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
