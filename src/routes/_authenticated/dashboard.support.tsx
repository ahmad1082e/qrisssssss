import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, LifeBuoy, Paperclip, Plus, Send } from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { HelpFaq } from "@/components/HelpFaq";
import { formatDateTime } from "@/lib/format";
import {
  createSupportTicket,
  getSupportAttachmentUrl,
  getSupportTicket,
  listSupportTickets,
  replySupportTicket,
  updateSupportTicketState,
  type TicketDetail,
} from "@/lib/support.functions";
import {
  ATTACHMENT_MAX_BYTES,
  TICKET_CATEGORIES,
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITIES,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUSES,
  TICKET_STATUS_LABELS,
  type TicketCategory,
  type TicketPriority,
  type TicketStatus,
} from "@/lib/support-shared";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/support")({
  head: () => ({
    meta: [
      { title: "Bantuan — FALYZX GATEWAY" },
      {
        name: "description",
        content: "Buat tiket bantuan dan pantau balasan admin FALYZX untuk toko kamu.",
      },
    ],
  }),
  component: SupportPage,
});

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground";
const textareaClass =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground";

type AttachmentPayload = { name: string; contentType: string; base64: string };

async function fileToAttachment(file: File): Promise<AttachmentPayload> {
  if (file.size > ATTACHMENT_MAX_BYTES) {
    throw new Error("Lampiran maksimal 2 MB.");
  }
  const buffer = await file.arrayBuffer();
  let binary = "";
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return { name: file.name, contentType: file.type, base64: btoa(binary) };
}

function StatusBadge({ status }: { status: TicketStatus }) {
  return (
    <span
      className={cn(
        "rounded px-1.5 py-0.5 text-xs font-medium",
        status === "open" && "bg-primary/10 text-primary-strong",
        status === "in_progress" && "bg-primary/10 text-primary-strong",
        status === "waiting_user" && "bg-yellow-500/15 text-yellow-700 dark:text-yellow-400",
        status === "resolved" && "bg-green-600/15 text-green-700 dark:text-green-400",
        status === "closed" && "bg-muted text-muted-foreground",
      )}
    >
      {TICKET_STATUS_LABELS[status]}
    </span>
  );
}

export function SupportPage() {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<TicketStatus | "">("");
  const [showCreate, setShowCreate] = useState(false);

  const fetchList = useServerFn(listSupportTickets);
  const list = useQuery({
    queryKey: ["support-tickets", statusFilter],
    queryFn: () => fetchList({ data: statusFilter ? { status: statusFilter } : {} }),
  });

  const fetchDetail = useServerFn(getSupportTicket);
  const detail = useQuery({
    queryKey: ["support-ticket", selectedId],
    queryFn: () => fetchDetail({ data: { ticketId: selectedId as string } }),
    enabled: Boolean(selectedId),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["support-tickets"] });
    void queryClient.invalidateQueries({ queryKey: ["support-ticket"] });
  };

  if (list.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (list.isError || !list.data) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Tiket bantuan gagal dimuat</AlertTitle>
        <AlertDescription>
          Daftar tiketmu tidak bisa ditampilkan saat ini. Panduan di halaman ini tetap bisa
          dibaca setelah kamu memuat ulang. Coba muat ulang halaman; bila masih gagal, periksa
          koneksi internet kamu lalu coba lagi sebentar lagi.
        </AlertDescription>
      </Alert>
    );
  }

  const data = list.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Bantuan</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {data.isGlobalAdmin
              ? "Kamu admin FALYZX. Semua tiket merchant tampil di sini."
              : "Cari panduan di bawah, atau buat tiket bila masalahmu belum terjawab."}
          </p>
        </div>
        {data.available && data.canWrite && !selectedId ? (
          <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
            <Plus className="size-4" /> Buat tiket
          </Button>
        ) : null}
      </div>

      <HelpFaq />

      {!data.available ? (
        <Alert>
          <LifeBuoy className="size-4" />
          <AlertTitle>Pusat Bantuan belum aktif</AlertTitle>
          <AlertDescription>
            Jalankan migration{" "}
            <code className="font-mono text-xs">20261213080000_support_center.sql</code> di Supabase
            SQL Editor dulu. Migration itu juga membuat bucket lampiran privat. Belum ada tiket yang
            ditampilkan sebelum migration jalan.
          </AlertDescription>
        </Alert>
      ) : null}

      {data.available && selectedId ? (
        <TicketDetailView
          detail={detail.data ?? null}
          loading={detail.isPending}
          error={detail.isError ? detail.error : null}
          isGlobalAdmin={data.isGlobalAdmin}
          canWrite={data.canWrite}
          onBack={() => setSelectedId(null)}
          onChanged={refresh}
        />
      ) : data.available ? (
        <>
          {showCreate && data.canWrite ? (
            <CreateTicketForm
              onCreated={(created) => {
                setShowCreate(false);
                refresh();
                setSelectedId(created.ticket.id);
              }}
            />
          ) : null}

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">Tiket</CardTitle>
                  <CardDescription>
                    {data.tickets.length} tiket
                    {statusFilter ? ` berstatus ${TICKET_STATUS_LABELS[statusFilter]}` : ""}.
                  </CardDescription>
                </div>
                <select
                  aria-label="Filter status tiket"
                  className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as TicketStatus | "")}
                >
                  <option value="">Semua status</option>
                  {TICKET_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {TICKET_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </div>
            </CardHeader>
            <CardContent>
              {data.tickets.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  Belum ada tiket. Buat tiket bila kamu butuh bantuan soal pembayaran, perangkat,
                  API, atau akun.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {data.tickets.map((ticket) => (
                    <li key={ticket.id}>
                      <button
                        type="button"
                        className="flex w-full flex-wrap items-center gap-2 py-3 text-left hover:bg-muted/40"
                        onClick={() => setSelectedId(ticket.id)}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-sm font-medium">
                            {ticket.subject}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {TICKET_CATEGORY_LABELS[ticket.category]} — prioritas{" "}
                            {TICKET_PRIORITY_LABELS[ticket.priority].toLowerCase()}
                            {ticket.storeName ? ` — ${ticket.storeName}` : ""}
                            {ticket.createdByEmail ? ` — ${ticket.createdByEmail}` : ""}
                            {" — pesan terakhir "}
                            {formatDateTime(ticket.lastMessageAt)}
                          </span>
                        </span>
                        <StatusBadge status={ticket.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}

function AttachmentInput({
  id,
  file,
  onFile,
}: {
  id: string;
  file: File | null;
  onFile: (file: File | null) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Lampiran (opsional, maksimal 2 MB)</Label>
      <Input
        id={id}
        type="file"
        accept="image/png,image/jpeg,image/webp,application/pdf,text/plain"
        onChange={(e) => onFile(e.target.files?.[0] ?? null)}
      />
      <p className="text-xs text-muted-foreground">
        PNG, JPG, WebP, PDF, atau TXT. Lampiran hanya bisa dibuka kamu dan admin FALYZX.
        {file ? ` Terpilih: ${file.name}` : ""}
      </p>
    </div>
  );
}

function CreateTicketForm({ onCreated }: { onCreated: (detail: TicketDetail) => void }) {
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<TicketCategory>("pembayaran");
  const [priority, setPriority] = useState<TicketPriority>("normal");
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const runCreate = useServerFn(createSupportTicket);
  const mutation = useMutation({
    mutationFn: async () =>
      runCreate({
        data: {
          subject: subject.trim(),
          category,
          priority,
          body: body.trim(),
          attachment: file ? await fileToAttachment(file) : undefined,
        },
      }),
    onSuccess: (created) => {
      toast.success("Tiket dibuat. Admin FALYZX akan membalas di tiket ini.");
      onCreated(created);
    },
    onError: (err: Error) => toast.error(err.message || "Tiket gagal dibuat."),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Buat tiket baru</CardTitle>
        <CardDescription>
          Ceritakan masalahnya dengan jelas. Jangan kirim API key, token, atau kata sandi di tiket.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="ticket-subject">Judul</Label>
            <Input
              id="ticket-subject"
              required
              minLength={3}
              maxLength={160}
              placeholder="Mis. pembayaran DANA tidak terdeteksi"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ticket-category">Kategori</Label>
              <select
                id="ticket-category"
                className={selectClass}
                value={category}
                onChange={(e) => setCategory(e.target.value as TicketCategory)}
              >
                {TICKET_CATEGORIES.map((item) => (
                  <option key={item} value={item}>
                    {TICKET_CATEGORY_LABELS[item]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ticket-priority">Prioritas</Label>
              <select
                id="ticket-priority"
                className={selectClass}
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
              >
                {TICKET_PRIORITIES.map((item) => (
                  <option key={item} value={item}>
                    {TICKET_PRIORITY_LABELS[item]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ticket-body">Isi tiket</Label>
            <textarea
              id="ticket-body"
              required
              rows={5}
              maxLength={5000}
              className={textareaClass}
              placeholder="Apa yang terjadi, sejak kapan, dan apa yang sudah kamu coba?"
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>
          <AttachmentInput id="ticket-attachment" file={file} onFile={setFile} />
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? "Mengirim..." : "Kirim tiket"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function TicketDetailView({
  detail,
  loading,
  error,
  isGlobalAdmin,
  canWrite,
  onBack,
  onChanged,
}: {
  detail: TicketDetail | null;
  loading: boolean;
  error: unknown;
  isGlobalAdmin: boolean;
  canWrite: boolean;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const runReply = useServerFn(replySupportTicket);
  const replyMutation = useMutation({
    mutationFn: async () => {
      if (!detail) throw new Error("Tiket belum dimuat.");
      return runReply({
        data: {
          ticketId: detail.ticket.id,
          body: body.trim(),
          attachment: file ? await fileToAttachment(file) : undefined,
        },
      });
    },
    onSuccess: () => {
      setBody("");
      setFile(null);
      toast.success("Balasan terkirim.");
      onChanged();
    },
    onError: (err: Error) => toast.error(err.message || "Balasan gagal dikirim."),
  });

  const runState = useServerFn(updateSupportTicketState);
  const stateMutation = useMutation({
    mutationFn: (input: { status?: TicketStatus; priority?: TicketPriority }) => {
      if (!detail) throw new Error("Tiket belum dimuat.");
      return runState({ data: { ticketId: detail.ticket.id, ...input } });
    },
    onSuccess: () => {
      toast.success("Tiket diperbarui.");
      onChanged();
    },
    onError: (err: Error) => toast.error(err.message || "Tiket gagal diperbarui."),
  });

  const runAttachmentUrl = useServerFn(getSupportAttachmentUrl);
  const attachmentMutation = useMutation({
    mutationFn: (messageId: string) => {
      if (!detail) throw new Error("Tiket belum dimuat.");
      return runAttachmentUrl({
        data: { ticketId: detail.ticket.id, messageId },
      });
    },
    onSuccess: (res) => {
      window.open(res.url, "_blank", "noopener,noreferrer");
    },
    onError: (err: Error) => toast.error(err.message || "Lampiran gagal dibuka."),
  });

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="space-y-4">
        <Button variant="outline" size="sm" onClick={onBack}>
          <ArrowLeft className="size-4" /> Kembali ke daftar tiket
        </Button>
        <Alert variant="destructive">
          <AlertTitle>Tiket gagal dimuat</AlertTitle>
          <AlertDescription>
            {error instanceof Error ? error.message : "Terjadi kesalahan."}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const { ticket, messages } = detail;
  const closed = ticket.status === "closed";

  return (
    <div className="space-y-4">
      <Button variant="outline" size="sm" onClick={onBack}>
        <ArrowLeft className="size-4" /> Daftar tiket
      </Button>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="text-base">{ticket.subject}</CardTitle>
              <CardDescription>
                {TICKET_CATEGORY_LABELS[ticket.category]} — prioritas{" "}
                {TICKET_PRIORITY_LABELS[ticket.priority].toLowerCase()}
                {ticket.storeName ? ` — ${ticket.storeName}` : ""}
                {" — dibuat "}
                {formatDateTime(ticket.createdAt)}
              </CardDescription>
            </div>
            <StatusBadge status={ticket.status} />
          </div>
          {canWrite ? (
            <div className="flex flex-wrap gap-2 pt-2">
              {isGlobalAdmin ? (
                <>
                  <select
                    aria-label="Status tiket"
                    className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                    value={ticket.status}
                    disabled={stateMutation.isPending}
                    onChange={(e) =>
                      stateMutation.mutate({ status: e.target.value as TicketStatus })
                    }
                  >
                    {TICKET_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {TICKET_STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Prioritas tiket"
                    className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                    value={ticket.priority}
                    disabled={stateMutation.isPending}
                    onChange={(e) =>
                      stateMutation.mutate({
                        priority: e.target.value as TicketPriority,
                      })
                    }
                  >
                    {TICKET_PRIORITIES.map((priority) => (
                      <option key={priority} value={priority}>
                        Prioritas {TICKET_PRIORITY_LABELS[priority].toLowerCase()}
                      </option>
                    ))}
                  </select>
                </>
              ) : closed ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={stateMutation.isPending}
                  onClick={() => stateMutation.mutate({ status: "open" })}
                >
                  Buka lagi tiket
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={stateMutation.isPending}
                  onClick={() => stateMutation.mutate({ status: "closed" })}
                >
                  Tutup tiket
                </Button>
              )}
            </div>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          {messages.map((message) => (
            <div
              key={message.id}
              className={cn(
                "rounded-md border border-border px-3 py-2.5",
                message.isAdmin && "border-primary/40 bg-primary/5",
              )}
            >
              <p className="text-xs font-medium">
                {message.isAdmin
                  ? "Admin FALYZX"
                  : message.isSelf
                    ? "Kamu"
                    : (message.authorEmail ?? "Pengguna")}
                <span className="ml-2 font-normal text-muted-foreground">
                  {formatDateTime(message.createdAt)}
                </span>
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm">{message.body}</p>
              {message.attachment ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2"
                  disabled={attachmentMutation.isPending}
                  onClick={() => attachmentMutation.mutate(message.id)}
                >
                  <Paperclip className="size-3.5" />
                  {message.attachment.name}
                  {message.attachment.size
                    ? ` (${Math.ceil(message.attachment.size / 1024)} KB)`
                    : ""}
                </Button>
              ) : null}
            </div>
          ))}

          {closed ? (
            <p className="text-sm text-muted-foreground">
              Tiket ini sudah ditutup. Buka lagi tiketnya atau buat tiket baru bila masih perlu
              bantuan.
            </p>
          ) : canWrite ? (
            <form
              className="space-y-3 border-t border-border pt-4"
              onSubmit={(e) => {
                e.preventDefault();
                replyMutation.mutate();
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="reply-body">
                  {isGlobalAdmin ? "Balasan admin" : "Balasan kamu"}
                </Label>
                <textarea
                  id="reply-body"
                  required
                  rows={4}
                  maxLength={5000}
                  className={textareaClass}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                />
              </div>
              <AttachmentInput id="reply-attachment" file={file} onFile={setFile} />
              <Button type="submit" disabled={replyMutation.isPending || !body.trim()}>
                <Send className="size-4" />
                {replyMutation.isPending ? "Mengirim..." : "Kirim balasan"}
              </Button>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">
              Role kamu baca saja, jadi kamu tidak bisa membalas tiket ini.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
