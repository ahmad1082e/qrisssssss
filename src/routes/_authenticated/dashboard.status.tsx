import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  ExternalLink,
  History,
  Layers,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Terminal,
  Webhook,
  Wrench,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  checkAdminAccessAction,
  createIncidentAction,
  getPublicSystemStatus,
  scheduleMaintenanceAction,
  triggerLiveHealthProbeAction,
  updateIncidentAction,
} from "@/lib/dashboard.functions";
import { MaintenanceControlSection } from "@/components/MaintenanceControlSection";
import { ObservabilitySection } from "@/components/ObservabilitySection";
import { formatDateTime } from "@/lib/format";
import type {
  IncidentSeverity,
  IncidentStatus,
  MonitoredServiceId,
  ServiceStatus,
  SystemIncident,
} from "@/lib/monitoring.server";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/status")({
  head: () => ({
    meta: [
      { title: "Kelola status — FALYZX GATEWAY" },
      {
        name: "description",
        content:
          "Dashboard administrasi pemantauan layanan, manajemen insiden dan jadwal pemeliharaan infrastruktur QRIS.",
      },
    ],
  }),
  component: DashboardStatusPage,
});

const SERVICE_OPTIONS: Array<{ id: MonitoredServiceId; name: string }> = [
  { id: "website", name: "Website & Dashboard" },
  { id: "api", name: "Public REST API" },
  { id: "database", name: "Database PostgreSQL" },
  { id: "webhook", name: "Webhook Delivery Engine" },
  { id: "telegram", name: "Telegram Bot Integration" },
  { id: "forwarder", name: "Android FALYZX Forwarder" },
  { id: "workers", name: "Background Workers & Cron" },
];

function getServiceIcon(id: MonitoredServiceId) {
  switch (id) {
    case "website":
      return Layers;
    case "api":
      return Terminal;
    case "database":
      return Database;
    case "webhook":
      return Webhook;
    case "telegram":
      return Send;
    case "forwarder":
      return Smartphone;
    case "workers":
      return Cpu;
    default:
      return Activity;
  }
}

function getStatusBadge(status: ServiceStatus) {
  switch (status) {
    case "OPERATIONAL":
      return (
        <Badge
          variant="outline"
          className="bg-success/10  text-success  border-success/30  text-[11px] gap-1 font-medium"
        >
          <CheckCircle2 className="size-3" />
          Operasional
        </Badge>
      );
    case "DEGRADED":
      return (
        <Badge
          variant="outline"
          className="bg-warning/10  text-warning  border-warning/30  text-[11px] gap-1 font-medium"
        >
          <AlertCircle className="size-3" />
          Degraded
        </Badge>
      );
    case "PARTIAL_OUTAGE":
      return (
        <Badge
          variant="outline"
          className="bg-warning/10  text-warning  border-warning/30  text-[11px] gap-1 font-medium"
        >
          <AlertTriangle className="size-3" />
          Gangguan Parsial
        </Badge>
      );
    case "MAJOR_OUTAGE":
      return (
        <Badge
          variant="outline"
          className="bg-destructive/10  text-destructive  border-destructive/30  text-[11px] gap-1 font-medium"
        >
          <XCircle className="size-3" />
          Gangguan Mayor
        </Badge>
      );
    case "MAINTENANCE":
      return (
        <Badge
          variant="outline"
          className="bg-primary/10  text-primary-strong  border-primary/30  text-[11px] gap-1 font-medium"
        >
          <Wrench className="size-3" />
          Pemeliharaan
        </Badge>
      );
    case "ERROR":
      return (
        <Badge
          variant="outline"
          className="bg-destructive/10 text-destructive border-destructive/30 text-[11px] gap-1 font-medium"
        >
          <XCircle className="size-3" />
          Pengecekan gagal
        </Badge>
      );
    case "UNKNOWN":
    default:
      return (
        <Badge
          variant="outline"
          className="bg-muted text-muted-foreground border-border text-[11px] gap-1 font-medium"
        >
          <Clock className="size-3" />
          Belum dicek
        </Badge>
      );
  }
}

function getIncidentStatusBadge(status: IncidentStatus) {
  switch (status) {
    case "INVESTIGATING":
      return (
        <Badge
          variant="outline"
          className="bg-warning/10  text-warning  border-warning/30 text-[10px]"
        >
          Penyelidikan
        </Badge>
      );
    case "IDENTIFIED":
      return (
        <Badge
          variant="outline"
          className="bg-warning/10  text-warning  border-warning/30 text-[10px]"
        >
          Teridentifikasi
        </Badge>
      );
    case "MONITORING":
      return (
        <Badge
          variant="outline"
          className="bg-primary/10  text-primary-strong  border-primary/30 text-[10px]"
        >
          Pemantauan
        </Badge>
      );
    case "RESOLVED":
      return (
        <Badge
          variant="outline"
          className="bg-success/10  text-success  border-success/30 text-[10px]"
        >
          Terselesaikan
        </Badge>
      );
  }
}

function getSeverityBadge(severity: IncidentSeverity) {
  switch (severity) {
    case "CRITICAL":
      return (
        <Badge
          variant="outline"
          className="bg-destructive/10 text-destructive   border-destructive/30 font-semibold text-[10px]"
        >
          Kritis
        </Badge>
      );
    case "MAJOR":
      return (
        <Badge
          variant="outline"
          className="bg-warning/10 text-warning   border-warning/30 font-medium text-[10px]"
        >
          Mayor
        </Badge>
      );
    case "MINOR":
      return (
        <Badge
          variant="outline"
          className="bg-warning/10 text-warning   border-warning/30 font-normal text-[10px]"
        >
          Minor
        </Badge>
      );
  }
}

function DashboardStatusPage() {
  const queryClient = useQueryClient();
  const fetchStatus = useServerFn(getPublicSystemStatus);
  const fetchAdminAccess = useServerFn(checkAdminAccessAction);
  const runLiveProbe = useServerFn(triggerLiveHealthProbeAction);
  const runCreateIncident = useServerFn(createIncidentAction);
  const runUpdateIncident = useServerFn(updateIncidentAction);
  const runScheduleMaintenance = useServerFn(scheduleMaintenanceAction);

  const { data: adminAccess } = useQuery({
    queryKey: ["admin-access-check"],
    queryFn: () => fetchAdminAccess({}),
  });
  const isAdmin = Boolean(adminAccess?.isAdmin);

  const {
    data: statusData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["admin-system-status"],
    queryFn: () => fetchStatus(),
    refetchInterval: 15_000,
  });

  // State for Create Incident Modal
  const [isCreateIncidentOpen, setIsCreateIncidentOpen] = useState(false);
  const [incidentTitle, setIncidentTitle] = useState("");
  const [incidentServiceId, setIncidentServiceId] = useState<MonitoredServiceId>("api");
  const [incidentSeverity, setIncidentSeverity] = useState<IncidentSeverity>("MINOR");
  const [incidentStatus, setIncidentStatus] = useState<IncidentStatus>("INVESTIGATING");
  const [incidentMessage, setIncidentMessage] = useState("");

  // State for Update Incident Modal
  const [isUpdateIncidentOpen, setIsUpdateIncidentOpen] = useState(false);
  const [selectedIncident, setSelectedIncident] = useState<SystemIncident | null>(null);
  const [updateStatus, setUpdateStatus] = useState<IncidentStatus>("MONITORING");
  const [updateMessage, setUpdateMessage] = useState("");

  // State for Schedule Maintenance Modal
  const [isMaintenanceOpen, setIsMaintenanceOpen] = useState(false);
  const [maintTitle, setMaintTitle] = useState("");
  const [maintServiceId, setMaintServiceId] = useState<MonitoredServiceId>("database");
  const [maintDesc, setMaintDesc] = useState("");
  const [maintStart, setMaintStart] = useState("");
  const [maintEnd, setMaintEnd] = useState("");

  // Mutations
  const probeMutation = useMutation({
    mutationFn: () => runLiveProbe(),
    onSuccess: (data) => {
      toast.success(
        `Live probe selesai: Latensi database ${data.latencies.database}ms, Forwarder ${data.latencies.forwarder}ms`,
      );
      void queryClient.invalidateQueries({ queryKey: ["admin-system-status"] });
      void queryClient.invalidateQueries({ queryKey: ["public-system-status"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Gagal menjalankan health probe.");
    },
  });

  const createIncidentMutation = useMutation({
    mutationFn: (data: {
      title: string;
      serviceId: MonitoredServiceId;
      severity: IncidentSeverity;
      status: IncidentStatus;
      initialMessage: string;
    }) => runCreateIncident({ data }),
    onSuccess: () => {
      toast.success("Insiden baru berhasil dicatat.");
      setIsCreateIncidentOpen(false);
      setIncidentTitle("");
      setIncidentMessage("");
      void queryClient.invalidateQueries({ queryKey: ["admin-system-status"] });
      void queryClient.invalidateQueries({ queryKey: ["public-system-status"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Gagal mencatat insiden.");
    },
  });

  const updateIncidentMutation = useMutation({
    mutationFn: (data: { incidentId: string; newStatus: IncidentStatus; message: string }) =>
      runUpdateIncident({ data }),
    onSuccess: () => {
      toast.success("Kronologi insiden berhasil diperbarui.");
      setIsUpdateIncidentOpen(false);
      setSelectedIncident(null);
      setUpdateMessage("");
      void queryClient.invalidateQueries({ queryKey: ["admin-system-status"] });
      void queryClient.invalidateQueries({ queryKey: ["public-system-status"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Gagal memperbarui insiden.");
    },
  });

  const maintenanceMutation = useMutation({
    mutationFn: (data: {
      title: string;
      serviceId: MonitoredServiceId;
      description: string;
      scheduledStart: string;
      scheduledEnd: string;
    }) => runScheduleMaintenance({ data }),
    onSuccess: () => {
      toast.success("Jadwal pemeliharaan berhasil ditambahkan.");
      setIsMaintenanceOpen(false);
      setMaintTitle("");
      setMaintDesc("");
      setMaintStart("");
      setMaintEnd("");
      void queryClient.invalidateQueries({ queryKey: ["admin-system-status"] });
      void queryClient.invalidateQueries({ queryKey: ["public-system-status"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Gagal menjadwalkan pemeliharaan.");
    },
  });

  const activeIncidents = statusData?.activeIncidents ?? [];
  const scheduledMaintenances = statusData?.scheduledMaintenances ?? [];
  const resolvedIncidents = statusData?.resolvedIncidents ?? [];
  const services = statusData?.services ?? [];
  const overallStatus = statusData?.overallStatus ?? "UNKNOWN";

  if (isLoading && !statusData) {
    return (
      <div className="space-y-6" role="status" aria-label="Memuat status sistem">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28 rounded-lg" />
          ))}
        </div>
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    );
  }

  if (isError && !statusData) {
    return (
      <div
        className="rounded-lg border border-destructive/30 bg-destructive/10 p-6 text-center"
        role="alert"
      >
        <p className="text-sm font-semibold">Status sistem gagal dimuat</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {error instanceof Error ? error.message : "Coba lagi sebentar lagi."}
        </p>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => void refetch()}>
          Coba lagi
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground ">
              Kelola status
            </h1>
            <Badge variant="outline" className="text-xs bg-muted ">
              Admin & Ops
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground ">
            Keadaan layanan, insiden, dan jadwal pemeliharaan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isAdmin && (
            <Badge
              variant="outline"
              className="h-8 px-2.5 text-[11px] border-warning/30 bg-warning/10 text-warning "
            >
              Hanya lihat (perlu admin)
            </Badge>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => probeMutation.mutate()}
            disabled={!isAdmin || probeMutation.isPending}
            className="h-8 gap-1.5 text-xs font-medium"
          >
            <RefreshCw
              className={cn("size-3.5", probeMutation.isPending && "animate-spin text-success")}
            />
            <span>{probeMutation.isPending ? "Memeriksa..." : "Uji Probe Live"}</span>
          </Button>

          <Link
            to="/status"
            target="_blank"
            className="inline-flex items-center gap-1.5 px-3 h-8 text-xs font-medium rounded-md bg-primary text-primary-foreground  hover:bg-primary/90  transition-colors"
          >
            <span>Status Page Publik</span>
            <ExternalLink className="size-3" />
          </Link>
        </div>
      </div>

      {/* KPI Overview Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card className="p-4 bg-card  border-border  shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Status Operasional</span>
            <Activity className="size-4 text-success" />
          </div>
          <div className="mt-2 flex items-center gap-2">{getStatusBadge(overallStatus)}</div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {statusData?.statusHeadline ?? "Hasil pengecekan belum tersedia"}
          </p>
        </Card>

        <Card className="p-4 bg-card  border-border  shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Rata-rata Latensi</span>
            <Clock className="size-4 text-primary-strong" />
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-foreground nums">
            {statusData?.systemMetrics.averageLatencyMs == null
              ? "Tidak diukur"
              : `${statusData.systemMetrics.averageLatencyMs} ms`}
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Dari komponen yang benar-benar diukur
          </p>
        </Card>

        <Card className="p-4 bg-card  border-border  shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Insiden Aktif</span>
            <AlertCircle className="size-4 text-warning" />
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-foreground nums">
            {activeIncidents.length}
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {activeIncidents.length === 0
              ? "Tidak ada eskalasi aktif"
              : `${activeIncidents.length} insiden membutuhkan tindakan`}
          </p>
        </Card>

        <Card className="p-4 bg-card  border-border  shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Pemeliharaan Terjadwal
            </span>
            <Wrench className="size-4 text-primary-strong" />
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-foreground nums">
            {scheduledMaintenances.length}
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Rencana perbaikan & optimasi database
          </p>
        </Card>
      </div>

      {/* 7 Monitored Services Grid */}
      <Card className="bg-card  border-border  shadow-xs">
        <CardHeader className="p-4 sm:p-5 border-b border-border ">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-semibold text-foreground ">
                Komponen Layanan Inti
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Pemeriksaan kesehatan real-time dari database PostgreSQL, background worker, dan
                koneksi forwarder.
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="divide-y divide-border ">
            {services.map((service) => {
              const Icon = getServiceIcon(service.id);
              return (
                <div
                  key={service.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-muted/50  transition-colors"
                >
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-lg bg-muted  text-foreground  mt-0.5">
                      <Icon className="size-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-foreground ">
                          {service.name}
                        </span>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {service.responseLatencyMs === null
                            ? "(tidak diukur)"
                            : `(${service.responseLatencyMs}ms)`}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground  mt-0.5">{service.description}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{service.checkNote}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 sm:self-center pl-11 sm:pl-0">
                    <div>{getStatusBadge(service.status)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Kesehatan antrean webhook keluar */}
      <Card className="bg-card border-border shadow-xs">
        <CardHeader className="p-4 sm:p-5 border-b border-border">
          <CardTitle className="text-base font-semibold">Antrean webhook keluar</CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            Pengiriman callback yang menunggu kirim ulang di server.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 sm:p-5 text-xs">
          {statusData?.outbox.available ? (
            <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div>
                <dt className="text-muted-foreground">Menunggu kirim ulang</dt>
                <dd className="nums mt-1 text-lg font-bold">{statusData.outbox.pending}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Sedang diproses</dt>
                <dd className="nums mt-1 text-lg font-bold">{statusData.outbox.processing}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Gagal, akan dicoba lagi</dt>
                <dd className="nums mt-1 text-lg font-bold">{statusData.outbox.failed}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Berhenti setelah percobaan habis</dt>
                <dd className="nums mt-1 text-lg font-bold">{statusData.outbox.dead}</dd>
              </div>
              {statusData.outbox.oldestPendingAt && (
                <p className="nums col-span-2 text-muted-foreground lg:col-span-4">
                  Antrean tertua menunggu sejak {formatDateTime(statusData.outbox.oldestPendingAt)}.
                </p>
              )}
            </dl>
          ) : (
            <p className="text-muted-foreground">
              {statusData && !statusData.outbox.available
                ? statusData.outbox.note
                : "Kesehatan antrean webhook belum diukur."}
            </p>
          )}
        </CardContent>
      </Card>

      <ObservabilitySection />

      <MaintenanceControlSection />

      {/* Incident & Maintenance Actions Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-border  bg-card  shadow-xs">
        <div>
          <h2 className="text-sm font-semibold text-foreground ">
            Eskalasi Insiden & Pemeliharaan
          </h2>
          <p className="text-xs text-muted-foreground">
            Publikasikan pembaruan status resmi yang dapat dilihat secara terbuka oleh seluruh
            pengguna dan mitra.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Create Incident Dialog */}
          <Dialog open={isCreateIncidentOpen} onOpenChange={setIsCreateIncidentOpen}>
            <DialogTrigger asChild>
              <Button
                size="sm"
                disabled={!isAdmin}
                className="h-8 gap-1.5 text-xs bg-destructive hover:bg-destructive/10 text-destructive-foreground shadow-xs disabled:opacity-50"
              >
                <Plus className="size-3.5" />
                <span>Catat Insiden Baru</span>
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="text-base font-semibold">
                  Publikasi Insiden Baru
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Insiden akan langsung muncul pada Status Page publik FALYZX GATEWAY.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3.5 py-2">
                <div className="space-y-1">
                  <Label className="text-xs">Judul Ringkas Insiden</Label>
                  <Input
                    placeholder="Contoh: Latensi Transaksi Bank Mandiri Meningkat"
                    value={incidentTitle}
                    onChange={(e) => setIncidentTitle(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Layanan Terdampak</Label>
                    <Select
                      value={incidentServiceId}
                      onValueChange={(val) => setIncidentServiceId(val as MonitoredServiceId)}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SERVICE_OPTIONS.map((opt) => (
                          <SelectItem key={opt.id} value={opt.id} className="text-xs">
                            {opt.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs">Tingkat Keparahan</Label>
                    <Select
                      value={incidentSeverity}
                      onValueChange={(val) => setIncidentSeverity(val as IncidentSeverity)}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="MINOR" className="text-xs">
                          Minor (Degradasi Kecil)
                        </SelectItem>
                        <SelectItem value="MAJOR" className="text-xs">
                          Mayor (Sebagian Fitur Terganggu)
                        </SelectItem>
                        <SelectItem value="CRITICAL" className="text-xs">
                          Kritis (Layanan Tidak Dapat Diakses)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Status Penanganan Awal</Label>
                  <Select
                    value={incidentStatus}
                    onValueChange={(val) => setIncidentStatus(val as IncidentStatus)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="INVESTIGATING" className="text-xs">
                        Investigating (Sedang Diselidiki)
                      </SelectItem>
                      <SelectItem value="IDENTIFIED" className="text-xs">
                        Identified (Akar Masalah Ditemukan)
                      </SelectItem>
                      <SelectItem value="MONITORING" className="text-xs">
                        Monitoring (Perbaikan Sedang Diawasi)
                      </SelectItem>
                      <SelectItem value="RESOLVED" className="text-xs">
                        Resolved (Insiden Selesai)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Kronologi & Pernyataan Publik</Label>
                  <Textarea
                    placeholder="Tuliskan keterangan detail yang jelas dan transparan..."
                    value={incidentMessage}
                    onChange={(e) => setIncidentMessage(e.target.value)}
                    rows={3}
                    className="text-xs resize-none"
                  />
                </div>
              </div>

              <DialogFooter>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsCreateIncidentOpen(false)}
                  className="h-8 text-xs"
                >
                  Batal
                </Button>
                <Button
                  size="sm"
                  disabled={
                    createIncidentMutation.isPending ||
                    !incidentTitle.trim() ||
                    !incidentMessage.trim()
                  }
                  onClick={() =>
                    createIncidentMutation.mutate({
                      title: incidentTitle,
                      serviceId: incidentServiceId,
                      severity: incidentSeverity,
                      status: incidentStatus,
                      initialMessage: incidentMessage,
                    })
                  }
                  className="h-8 text-xs bg-destructive hover:bg-destructive/10 text-destructive-foreground"
                >
                  {createIncidentMutation.isPending ? "Menerbitkan..." : "Terbitkan Insiden"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Schedule Maintenance Dialog */}
          <Dialog open={isMaintenanceOpen} onOpenChange={setIsMaintenanceOpen}>
            <DialogTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                disabled={!isAdmin}
                className="h-8 gap-1.5 text-xs text-foreground  disabled:opacity-50"
              >
                <Calendar className="size-3.5" />
                <span>Jadwalkan Maintenance</span>
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="text-base font-semibold">
                  Jadwalkan Pemeliharaan
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Informasikan pemeliharaan terjadwal kepada pengguna sebelum pekerjaan teknis
                  dimulai.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3.5 py-2">
                <div className="space-y-1">
                  <Label className="text-xs">Judul Pekerjaan Pemeliharaan</Label>
                  <Input
                    placeholder="Contoh: Migrasi Node Database PostgreSQL"
                    value={maintTitle}
                    onChange={(e) => setMaintTitle(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Layanan Terkait</Label>
                  <Select
                    value={maintServiceId}
                    onValueChange={(val) => setMaintServiceId(val as MonitoredServiceId)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SERVICE_OPTIONS.map((opt) => (
                        <SelectItem key={opt.id} value={opt.id} className="text-xs">
                          {opt.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Rencana Dampak & Keterangan</Label>
                  <Textarea
                    placeholder="Jelaskan estimasi downtime atau apakah layanan tetap berjalan..."
                    value={maintDesc}
                    onChange={(e) => setMaintDesc(e.target.value)}
                    rows={3}
                    className="text-xs resize-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Waktu Mulai</Label>
                    <Input
                      type="datetime-local"
                      value={maintStart}
                      onChange={(e) => setMaintStart(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Waktu Selesai</Label>
                    <Input
                      type="datetime-local"
                      value={maintEnd}
                      onChange={(e) => setMaintEnd(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              </div>

              <DialogFooter>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsMaintenanceOpen(false)}
                  className="h-8 text-xs"
                >
                  Batal
                </Button>
                <Button
                  size="sm"
                  disabled={
                    maintenanceMutation.isPending ||
                    !maintTitle.trim() ||
                    !maintDesc.trim() ||
                    !maintStart ||
                    !maintEnd
                  }
                  onClick={() =>
                    maintenanceMutation.mutate({
                      title: maintTitle,
                      serviceId: maintServiceId,
                      description: maintDesc,
                      scheduledStart: new Date(maintStart).toISOString(),
                      scheduledEnd: new Date(maintEnd).toISOString(),
                    })
                  }
                  className="h-8 text-xs bg-primary hover:bg-primary text-primary-foreground"
                >
                  {maintenanceMutation.isPending ? "Menyimpan..." : "Simpan Jadwal"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Active Incidents Section */}
      <Card className="bg-card  border-border  shadow-xs">
        <CardHeader className="p-4 sm:p-5 border-b border-border ">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base font-semibold text-foreground  flex items-center gap-2">
              <AlertCircle className="size-4 text-warning" />
              <span>Insiden Aktif yang Sedang Ditangani</span>
            </CardTitle>
            <Badge variant="outline" className="text-xs font-mono">
              {activeIncidents.length} Aktif
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-5">
          {activeIncidents.length === 0 ? (
            <div className="text-center py-8">
              <div className="size-10 rounded-full bg-success/10  text-success flex items-center justify-center mx-auto mb-2">
                <CheckCircle2 className="size-5" />
              </div>
              <h3 className="text-sm font-semibold text-foreground ">
                Semua Layanan Berjalan Normal
              </h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto mt-0.5">
                Tidak ada insiden atau gangguan operasional aktif saat ini.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {activeIncidents.map((incident) => (
                <div
                  key={incident.id}
                  className="p-4 rounded-xl border border-warning/30  bg-warning/10  space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-foreground ">
                          {incident.title}
                        </span>
                        {getSeverityBadge(incident.severity)}
                        {getIncidentStatusBadge(incident.status)}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Layanan:{" "}
                        <strong className="text-foreground ">{incident.serviceName}</strong> •
                        Dimulai: {formatDateTime(incident.createdAt)}
                      </p>
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedIncident(incident);
                        setUpdateStatus(incident.status);
                        setIsUpdateIncidentOpen(true);
                      }}
                      className="h-7 text-xs font-medium self-start sm:self-auto bg-card "
                    >
                      Perbarui Status
                    </Button>
                  </div>

                  {/* Incident updates history */}
                  <div className="pt-2 border-t border-warning/30  space-y-2">
                    <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                      Kronologi Pembaruan:
                    </span>
                    <div className="space-y-2">
                      {incident.updates.map((upd) => (
                        <div
                          key={upd.id}
                          className="text-xs p-2.5 rounded-lg bg-white/80  border border-border  space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-[11px] text-foreground ">
                              {getIncidentStatusBadge(upd.status)}
                            </span>
                            <span className="text-[10px] text-muted-foreground">
                              {formatDateTime(upd.timestamp)}
                            </span>
                          </div>
                          <p className="text-muted-foreground ">{upd.message}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Update Incident Modal */}
      <Dialog open={isUpdateIncidentOpen} onOpenChange={setIsUpdateIncidentOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Perbarui Status Insiden</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {selectedIncident ? selectedIncident.title : "Perbarui perkembangan investigasi"}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 py-2">
            <div className="space-y-1">
              <Label className="text-xs">Status Baru</Label>
              <Select
                value={updateStatus}
                onValueChange={(val) => setUpdateStatus(val as IncidentStatus)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="INVESTIGATING" className="text-xs">
                    Investigating (Sedang Diselidiki)
                  </SelectItem>
                  <SelectItem value="IDENTIFIED" className="text-xs">
                    Identified (Akar Masalah Ditemukan)
                  </SelectItem>
                  <SelectItem value="MONITORING" className="text-xs">
                    Monitoring (Perbaikan Sedang Diawasi)
                  </SelectItem>
                  <SelectItem value="RESOLVED" className="text-xs">
                    Resolved (Insiden Selesai & Ditutup)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Pesan Pembaruan / Kronologi</Label>
              <Textarea
                placeholder="Tuliskan perkembangan terbaru untuk publik dan merchant..."
                value={updateMessage}
                onChange={(e) => setUpdateMessage(e.target.value)}
                rows={3}
                className="text-xs resize-none"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsUpdateIncidentOpen(false)}
              className="h-8 text-xs"
            >
              Batal
            </Button>
            <Button
              size="sm"
              disabled={
                updateIncidentMutation.isPending || !selectedIncident || !updateMessage.trim()
              }
              onClick={() => {
                if (!selectedIncident) return;
                updateIncidentMutation.mutate({
                  incidentId: selectedIncident.id,
                  newStatus: updateStatus,
                  message: updateMessage,
                });
              }}
              className="h-8 text-xs bg-primary hover:bg-primary/90 text-primary-foreground"
            >
              {updateIncidentMutation.isPending ? "Menyimpan..." : "Simpan Pembaruan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Scheduled Maintenances Section */}
      <Card className="bg-card  border-border  shadow-xs">
        <CardHeader className="p-4 sm:p-5 border-b border-border ">
          <CardTitle className="text-base font-semibold text-foreground  flex items-center gap-2">
            <Wrench className="size-4 text-primary-strong" />
            <span>Jadwal Pemeliharaan Mendatang</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          {scheduledMaintenances.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4 text-center">
              Tidak ada jadwal pemeliharaan mendatang.
            </p>
          ) : (
            <div className="space-y-3">
              {scheduledMaintenances.map((maint) => (
                <div
                  key={maint.id}
                  className="p-3.5 rounded-lg border border-border  bg-muted/50  flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-foreground ">{maint.title}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {maint.serviceName}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{maint.description}</p>
                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      <Clock className="size-3" />
                      <span>
                        {formatDateTime(maint.scheduledStart)} —{" "}
                        {formatDateTime(maint.scheduledEnd)}
                      </span>
                    </div>
                  </div>

                  <Badge
                    variant="outline"
                    className="self-start sm:self-center text-primary-strong  border-primary/30  bg-primary/10  text-xs"
                  >
                    Terjadwal
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Resolved Incidents History */}
      <Card className="bg-card  border-border  shadow-xs">
        <CardHeader className="p-4 sm:p-5 border-b border-border ">
          <CardTitle className="text-base font-semibold text-foreground  flex items-center gap-2">
            <History className="size-4 text-muted-foreground" />
            <span>Riwayat Insiden Terselesaikan</span>
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            Arsip transparansi insiden yang telah berhasil ditangani dan ditutup.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          {resolvedIncidents.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4 text-center">
              Belum ada riwayat insiden lampau.
            </p>
          ) : (
            <div className="space-y-3">
              {resolvedIncidents.map((inc) => (
                <div
                  key={inc.id}
                  className="p-3.5 rounded-lg border border-border  bg-muted/30  space-y-2"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-xs text-foreground ">{inc.title}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {inc.serviceName}
                      </Badge>
                    </div>
                    <Badge
                      variant="outline"
                      className="bg-success/10  text-success  border-success/30 text-[10px] self-start sm:self-auto"
                    >
                      Terselesaikan
                    </Badge>
                  </div>

                  {inc.updates[0] && (
                    <p className="text-xs text-muted-foreground italic">
                      &quot;{inc.updates[0].message}&quot;
                    </p>
                  )}

                  <div className="text-[10px] text-muted-foreground">
                    Selesai: {inc.resolvedAt ? formatDateTime(inc.resolvedAt) : "-"}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
