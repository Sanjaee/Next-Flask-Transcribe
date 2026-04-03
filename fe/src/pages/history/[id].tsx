import { useState, useEffect } from "react";
import Head from "next/head";
import { useRouter } from "next/router";
import { useSession } from "next-auth/react";
import Navbar from "@/components/general/Navbar";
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
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/hooks/use-toast";
import {
  Clock,
  Globe,
  Copy,
  Check,
  Trash2,
  ArrowLeft,
  Loader2,
  FileText,
  Calendar,
} from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

interface Segment {
  start: number;
  end: number;
  text: string;
}

interface TranscriptionDetail {
  id: string;
  user_id: string;
  file_name: string;
  language: string;
  language_probability: number;
  duration: number;
  text: string;
  segments: Segment[];
  created_at: string;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function TranscriptionDetailPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const { id } = router.query;

  const [item, setItem] = useState<TranscriptionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [copiedSegment, setCopiedSegment] = useState<number | null>(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/login?callbackUrl=/history");
      return;
    }
    if (status === "authenticated" && id && session?.accessToken) {
      (async () => {
        setLoading(true);
        try {
          const res = await fetch(`${API_URL}/api/v1/transcriptions/${id}`, {
            headers: { Authorization: `Bearer ${session.accessToken}` },
          });
          if (!res.ok) throw new Error("Not found");
          setItem(await res.json());
        } catch {
          toast({ variant: "destructive", title: "Error", description: "Transkrip tidak ditemukan" });
          router.push("/history");
        } finally {
          setLoading(false);
        }
      })();
    }
  }, [status, id, session?.accessToken, router]);

  const handleCopyAll = async () => {
    if (!item) return;
    await navigator.clipboard.writeText(item.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast({ title: "Tersalin", description: "Seluruh teks disalin ke clipboard" });
  };

  const handleCopySegment = async (seg: Segment, index: number) => {
    const text = `[${formatTime(seg.start)}] ${seg.text}`;
    await navigator.clipboard.writeText(text);
    setCopiedSegment(index);
    setTimeout(() => setCopiedSegment(null), 2000);
    toast({ title: "Segmen tersalin", description: seg.text.slice(0, 60) + (seg.text.length > 60 ? "..." : "") });
  };

  const handleDelete = async () => {
    if (!item || !session?.accessToken) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/transcriptions/${item.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${session.accessToken}` },
      });
      if (!res.ok) throw new Error("Failed");
      toast({ title: "Dihapus", description: "Transkrip berhasil dihapus" });
      router.push("/history");
    } catch {
      toast({ variant: "destructive", title: "Gagal", description: "Tidak bisa menghapus" });
    } finally {
      setDeleting(false);
    }
  };

  if (status === "loading" || loading) {
    return (
      <>
        <Navbar />
        <div className="min-h-screen bg-gradient-to-b from-background to-muted/30 pt-24">
          <div className="mx-auto max-w-3xl space-y-4 px-4">
            <Skeleton className="h-10 w-48" />
            <Skeleton className="h-40 w-full rounded-xl" />
            <Skeleton className="h-60 w-full rounded-xl" />
          </div>
        </div>
      </>
    );
  }

  if (!item) return null;

  return (
    <>
      <Head>
        <title>{item.file_name} - Transkrip</title>
      </Head>
      <Navbar />

      <div className="min-h-screen bg-gradient-to-b from-background to-muted/30">
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-20">
          {/* Back + Actions */}
          <div className="mb-6 flex items-center justify-between">
            <Button variant="ghost" size="sm" onClick={() => router.push("/history")}>
              <ArrowLeft className="size-4" />
              Kembali
            </Button>
            <div className="flex gap-1.5">
              <Button variant="outline" size="sm" onClick={handleCopyAll}>
                {copied ? <Check className="size-3.5 text-green-500" /> : <Copy className="size-3.5" />}
                {copied ? "Tersalin!" : "Salin Semua"}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setShowDeleteDialog(true)}>
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          </div>

          {/* Info Card */}
          <Card className="mb-6">
            <CardHeader>
              <div className="flex items-start gap-3">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                  <FileText className="size-5 text-primary" />
                </div>
                <div>
                  <CardTitle className="text-lg">{item.file_name}</CardTitle>
                  <CardDescription className="mt-1 flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="gap-1">
                      <Globe className="size-3" />
                      {item.language?.toUpperCase()} ({(item.language_probability * 100).toFixed(1)}%)
                    </Badge>
                    <Badge variant="secondary" className="gap-1">
                      <Clock className="size-3" />
                      {formatTime(item.duration)}
                    </Badge>
                    <Badge variant="secondary">
                      {item.segments?.length || 0} segmen
                    </Badge>
                  </CardDescription>
                  <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                    <Calendar className="size-3" />
                    {formatDate(item.created_at)}
                  </p>
                </div>
              </div>
            </CardHeader>
          </Card>

          {/* Full Text */}
          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="text-base">Teks Lengkap</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="rounded-lg bg-muted/50 p-4">
                <p className="whitespace-pre-wrap text-sm leading-relaxed">{item.text}</p>
              </div>
            </CardContent>
          </Card>

          {/* Segments */}
          {item.segments && item.segments.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Timestamp per Segmen</CardTitle>
                <CardDescription>Klik segmen untuk menyalin</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="max-h-96 space-y-1 overflow-y-auto rounded-lg border">
                  {item.segments.map((seg, i) => (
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
                      <span className="shrink-0">
                        {copiedSegment === i ? (
                          <Check className="size-3.5 text-green-500" />
                        ) : (
                          <Copy className="size-3.5 text-muted-foreground/50" />
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Delete Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-destructive/10">
              <Trash2 className="size-6 text-destructive" />
            </div>
            <DialogTitle className="text-center">Hapus Transkrip?</DialogTitle>
            <DialogDescription className="text-center">
              Transkrip &ldquo;{item.file_name}&rdquo; akan dihapus permanen.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex gap-2 sm:flex-row">
            <Button variant="outline" className="flex-1" onClick={() => setShowDeleteDialog(false)}>
              Batal
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              disabled={deleting}
              onClick={handleDelete}
            >
              {deleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              Hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
