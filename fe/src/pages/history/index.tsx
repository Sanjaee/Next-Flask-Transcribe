import { useState, useEffect, useCallback } from "react";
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
  FileText,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  History,
  ArrowRight,
} from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

interface TranscriptionItem {
  id: string;
  user_id: string;
  file_name: string;
  language: string;
  language_probability: number;
  duration: number;
  text: string;
  segments: { start: number; end: number; text: string }[];
  created_at: string;
}

interface PaginatedResponse {
  data: TranscriptionItem[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function HistoryPage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  const [items, setItems] = useState<TranscriptionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchHistory = useCallback(async (p: number) => {
    if (!session?.accessToken) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/transcriptions?page=${p}&per_page=10`, {
        headers: { Authorization: `Bearer ${session.accessToken}` },
      });
      if (!res.ok) throw new Error("Failed to fetch");
      const data: PaginatedResponse = await res.json();
      setItems(data.data || []);
      setTotalPages(data.pages);
      setTotal(data.total);
      setPage(data.page);
    } catch {
      toast({ variant: "destructive", title: "Gagal", description: "Tidak bisa memuat history" });
    } finally {
      setLoading(false);
    }
  }, [session?.accessToken]);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/login?callbackUrl=/history");
      return;
    }
    if (status === "authenticated") {
      fetchHistory(page);
    }
  }, [status, page, fetchHistory, router]);

  const handleDelete = async () => {
    if (!deleteId || !session?.accessToken) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/transcriptions/${deleteId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${session.accessToken}` },
      });
      if (!res.ok) throw new Error("Failed to delete");
      toast({ title: "Dihapus", description: "Transkrip berhasil dihapus" });
      setDeleteId(null);
      fetchHistory(page);
    } catch {
      toast({ variant: "destructive", title: "Gagal", description: "Tidak bisa menghapus" });
    } finally {
      setDeleting(false);
    }
  };

  if (status === "loading") {
    return (
      <>
        <Navbar />
        <div className="min-h-screen bg-gradient-to-b from-background to-muted/30 pt-24">
          <div className="mx-auto max-w-3xl space-y-4 px-4">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-28 w-full rounded-xl" />
            ))}
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <Head>
        <title>History Transkrip</title>
      </Head>
      <Navbar />

      <div className="min-h-screen bg-gradient-to-b from-background to-muted/30">
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-20">
          <div className="mb-8">
            <h1 className="text-3xl font-bold tracking-tight">History Transkrip</h1>
            <p className="mt-1 text-muted-foreground">
              {total > 0 ? `${total} transkrip tersimpan` : "Belum ada transkrip"}
            </p>
          </div>

          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-28 w-full rounded-xl" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-16">
                <div className="mb-4 flex size-16 items-center justify-center rounded-full bg-muted">
                  <History className="size-8 text-muted-foreground" />
                </div>
                <p className="text-lg font-medium">Belum ada transkrip</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Upload video atau audio untuk mulai mentranskrip
                </p>
                <Button className="mt-4" onClick={() => router.push("/")}>
                  Mulai Transkrip
                </Button>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="space-y-3">
                {items.map((item) => (
                  <Card
                    key={item.id}
                    className="cursor-pointer transition-shadow hover:shadow-md"
                    onClick={() => router.push(`/history/${item.id}`)}
                  >
                    <CardContent className="flex items-center gap-4 py-4">
                      <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                        <FileText className="size-5 text-primary" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{item.file_name}</p>
                        <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                          {item.text?.slice(0, 120) || "—"}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <Badge variant="secondary" className="gap-1 text-[10px]">
                            <Globe className="size-2.5" />
                            {item.language?.toUpperCase()}
                          </Badge>
                          <Badge variant="secondary" className="gap-1 text-[10px]">
                            <Clock className="size-2.5" />
                            {formatTime(item.duration)}
                          </Badge>
                          <span className="text-[10px] text-muted-foreground">
                            {formatDate(item.created_at)}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteId(item.id);
                          }}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                        <ArrowRight className="size-4 text-muted-foreground/50" />
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="mt-6 flex items-center justify-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    <ChevronLeft className="size-4" />
                  </Button>
                  <span className="text-sm text-muted-foreground">
                    {page} / {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Delete Dialog */}
      <Dialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-destructive/10">
              <Trash2 className="size-6 text-destructive" />
            </div>
            <DialogTitle className="text-center">Hapus Transkrip?</DialogTitle>
            <DialogDescription className="text-center">
              Transkrip ini akan dihapus permanen dan tidak bisa dikembalikan.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex gap-2 sm:flex-row">
            <Button variant="outline" className="flex-1" onClick={() => setDeleteId(null)}>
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
