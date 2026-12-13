import { useState } from "react";
import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Mail, ShieldCheck, Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format";
import {
  acceptTeamInvite,
  changeTeamMemberRole,
  getTeamOverview,
  inviteTeamMember,
  revokeTeamMember,
  type MemberListItem,
} from "@/lib/team.functions";
import {
  MEMBER_ROLES,
  MEMBER_ROLE_DESCRIPTIONS,
  MEMBER_ROLE_LABELS,
  MEMBER_STATUS_LABELS,
  can,
  type MemberRole,
} from "@/lib/team-shared";

export const Route = createFileRoute("/_authenticated/dashboard/team")({
  validateSearch: z.object({ invite: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Tim — FALYZX GATEWAY" },
      {
        name: "description",
        content: "Undang anggota tim toko kamu dengan role admin, developer, finance, atau viewer.",
      },
    ],
  }),
  component: TeamPage,
});

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground";

export function TeamPage() {
  const { invite } = useSearch({ strict: false }) as { invite?: string };
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MemberRole>("viewer");
  const [lastInviteLink, setLastInviteLink] = useState<string | null>(null);

  const fetchOverview = useServerFn(getTeamOverview);
  const overview = useQuery({
    queryKey: ["team-overview"],
    queryFn: () => fetchOverview(),
  });

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ["team-overview"] });

  const runInvite = useServerFn(inviteTeamMember);
  const inviteMutation = useMutation({
    mutationFn: () => runInvite({ data: { email: email.trim(), role } }),
    onSuccess: (res) => {
      const link = `${window.location.origin}${res.invitePath}`;
      setLastInviteLink(link);
      setEmail("");
      toast.success(`Undangan untuk ${res.member.email} dibuat. Salin tautannya sekarang.`);
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message || "Undangan gagal dibuat."),
  });

  const runAccept = useServerFn(acceptTeamInvite);
  const acceptMutation = useMutation({
    mutationFn: (token: string) => runAccept({ data: { token } }),
    onSuccess: (res) => {
      toast.success(`Kamu bergabung ke ${res.storeName} sebagai ${MEMBER_ROLE_LABELS[res.role]}.`);
      void queryClient.invalidateQueries();
    },
    onError: (err: Error) => toast.error(err.message || "Undangan gagal diterima."),
  });

  const runChangeRole = useServerFn(changeTeamMemberRole);
  const roleMutation = useMutation({
    mutationFn: (input: { memberId: string; role: MemberRole }) => runChangeRole({ data: input }),
    onSuccess: () => {
      toast.success("Role anggota diubah.");
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message || "Role gagal diubah."),
  });

  const runRevoke = useServerFn(revokeTeamMember);
  const revokeMutation = useMutation({
    mutationFn: (memberId: string) => runRevoke({ data: { memberId } }),
    onSuccess: () => {
      toast.success("Akses anggota dicabut.");
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message || "Akses gagal dicabut."),
  });

  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Tautan undangan tersalin.");
    } catch {
      toast.error("Gagal menyalin. Salin tautannya manual.");
    }
  }

  if (overview.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (overview.isError || !overview.data) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Tim gagal dimuat</AlertTitle>
        <AlertDescription>
          {overview.error instanceof Error
            ? overview.error.message
            : "Terjadi kesalahan. Coba muat ulang halaman."}
        </AlertDescription>
      </Alert>
    );
  }

  const data = overview.data;
  const canManage = can(data.myRole, "team.manage");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Tim</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Anggota tim {data.storeName}. Role kamu: {MEMBER_ROLE_LABELS[data.myRole]}.
        </p>
      </div>

      {invite ? (
        <Alert>
          <Mail className="size-4" />
          <AlertTitle>Kamu membuka tautan undangan tim</AlertTitle>
          <AlertDescription className="space-y-3">
            <p>
              Undangan hanya bisa diterima bila email akun kamu sama dengan email yang diundang
              {data.myEmail ? ` (kamu masuk sebagai ${data.myEmail})` : ""}.
            </p>
            <Button
              size="sm"
              disabled={acceptMutation.isPending}
              onClick={() => acceptMutation.mutate(invite)}
            >
              {acceptMutation.isPending ? "Memproses..." : "Terima undangan"}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {!data.available ? (
        <Alert>
          <Users className="size-4" />
          <AlertTitle>Fitur tim belum aktif</AlertTitle>
          <AlertDescription>
            Jalankan migration{" "}
            <code className="font-mono text-xs">20261213060000_merchant_members.sql</code> di
            Supabase SQL Editor dulu. Sampai migration itu jalan, hanya pemilik toko yang bisa masuk
            dashboard, seperti sekarang.
          </AlertDescription>
        </Alert>
      ) : null}

      {data.pendingInvitesForMe.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Undangan untuk kamu</CardTitle>
            <CardDescription>
              Ada undangan menunggu untuk email kamu. Buka tautan undangan dari pengundang untuk
              menerimanya.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.pendingInvitesForMe.map((pending, i) => (
              <div
                key={`${pending.storeName}-${i}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
              >
                <span>
                  {pending.storeName} — {MEMBER_ROLE_LABELS[pending.role]}
                </span>
                <span className="text-xs text-muted-foreground">
                  Berlaku sampai {formatDateTime(pending.expiresAt)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {data.available && canManage ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserPlus className="size-4" /> Undang anggota
            </CardTitle>
            <CardDescription>
              Tautan undangan ditampilkan sekali dan berlaku 7 hari. Kirim tautannya ke orang yang
              kamu undang; dia harus masuk dengan email yang sama.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              className="grid gap-3 sm:grid-cols-[1fr_220px_auto] sm:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                inviteMutation.mutate();
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="invite-email">Email anggota</Label>
                <Input
                  id="invite-email"
                  type="email"
                  required
                  placeholder="kasir@tokokamu.id"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="invite-role">Role</Label>
                <select
                  id="invite-role"
                  className={selectClass}
                  value={role}
                  onChange={(e) => setRole(e.target.value as MemberRole)}
                >
                  {MEMBER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {MEMBER_ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>
              <Button type="submit" disabled={inviteMutation.isPending || !email.trim()}>
                {inviteMutation.isPending ? "Membuat..." : "Buat undangan"}
              </Button>
            </form>
            <p className="text-xs text-muted-foreground">{MEMBER_ROLE_DESCRIPTIONS[role]}</p>
            {lastInviteLink ? (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2">
                <code className="min-w-0 flex-1 truncate font-mono text-xs">{lastInviteLink}</code>
                <Button size="sm" variant="outline" onClick={() => void copyLink(lastInviteLink)}>
                  <Copy className="size-3.5" /> Salin
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {data.available ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="size-4" /> Anggota
            </CardTitle>
            <CardDescription>
              Permission ditegakkan di server sesuai role. Viewer hanya bisa membaca, finance
              mengurus transaksi dan laporan, developer mengurus integrasi, admin dan pemilik bisa
              semua.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.members.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Belum ada anggota tim. Undang kasir atau developer kamu dari form di atas.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {data.members.map((member) => (
                  <MemberRow
                    key={member.id}
                    member={member}
                    canManage={canManage}
                    busy={roleMutation.isPending || revokeMutation.isPending}
                    onRole={(next) => roleMutation.mutate({ memberId: member.id, role: next })}
                    onRevoke={() => revokeMutation.mutate(member.id)}
                  />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function MemberRow({
  member,
  canManage,
  busy,
  onRole,
  onRevoke,
}: {
  member: MemberListItem;
  canManage: boolean;
  busy: boolean;
  onRole: (role: MemberRole) => void;
  onRevoke: () => void;
}) {
  const revoked = member.status === "revoked";
  return (
    <li className="flex flex-col gap-3 py-3 sm:flex-row sm:flex-wrap sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="break-all text-sm font-medium">
          {member.email}
          {member.isSelf ? (
            <span className="ml-2 text-xs font-normal text-muted-foreground">(kamu)</span>
          ) : null}
        </p>
        <p className="text-xs text-muted-foreground">
          {MEMBER_STATUS_LABELS[member.status]}
          {member.status === "invited" && member.inviteExpiresAt
            ? ` — berlaku sampai ${formatDateTime(member.inviteExpiresAt)}`
            : ""}
          {member.status === "active" && member.acceptedAt
            ? ` sejak ${formatDateTime(member.acceptedAt)}`
            : ""}
        </p>
      </div>
      {canManage && !revoked ? (
        <div className="flex items-center gap-2">
          <select
            aria-label={`Role ${member.email}`}
            className="h-9 flex-1 rounded-md border border-input bg-background px-2 text-sm sm:flex-none"
            value={member.role}
            disabled={busy}
            onChange={(e) => onRole(e.target.value as MemberRole)}
          >
            {MEMBER_ROLES.map((r) => (
              <option key={r} value={r}>
                {MEMBER_ROLE_LABELS[r]}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => {
              if (window.confirm(`Cabut akses ${member.email} dari toko ini?`)) onRevoke();
            }}
          >
            <Trash2 className="size-3.5" /> Cabut
          </Button>
        </div>
      ) : (
        <span className="text-sm text-muted-foreground">{MEMBER_ROLE_LABELS[member.role]}</span>
      )}
    </li>
  );
}
