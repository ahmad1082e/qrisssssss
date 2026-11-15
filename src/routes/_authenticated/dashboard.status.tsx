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
      { title: "Pusat Kontrol Status & Insiden — FALYZX GATEWAY" },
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
          className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800 text-[11px] gap-1 font-medium"
        >
          <CheckCircle2 className="size-3" />
          Operasional
        </Badge>
      );
    case "DEGRADED":
      return (
        <Badge
          variant="outline"
          className="bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800 text-[11px] gap-1 font-medium"
        >
          <AlertCircle className="size-3" />
          Degraded
        </Badge>
      );
    case "PARTIAL_OUTAGE":
      return (
        <Badge
          variant="outline"
          className="bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-400 border-orange-200 dark:border-orange-800 text-[11px] gap-1 font-medium"
        >
          <AlertTriangle className="size-3" />
          Gangguan Parsial
        </Badge>
      );
    case "MAJOR_OUTAGE":
      return (
        <Badge
          variant="outline"
          className="bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800 text-[11px] gap-1 font-medium"
        >
          <XCircle className="size-3" />
          Gangguan Mayor
        </Badge>
      );
    case "MAINTENANCE":
      return (
        <Badge
          variant="outline"
          className="bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 border-sky-200 dark:border-sky-800 text-[11px] gap-1 font-medium"
        >
          <Wrench className="size-3" />
          Pemeliharaan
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
          className="bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 border-amber-200 text-[10px]"
        >
          Penyelidikan
        </Badge>
      );
    case "IDENTIFIED":
      return (
        <Badge
          variant="outline"
          className="bg-orange-50 dark:bg-orange-950/30 text-orange-700 dark:text-orange-400 border-orange-200 text-[10px]"
        >
          Teridentifikasi
        </Badge>
      );
    case "MONITORING":
      return (
        <Badge
          variant="outline"
          className="bg-sky-50 dark:bg-sky-950/30 text-sky-700 dark:text-sky-400 border-sky-200 text-[10px]"
        >
          Pemantauan
        </Badge>
      );
    case "RESOLVED":
      return (
        <Badge
          variant="outline"
          className="bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border-emerald-200 text-[10px]"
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
          className="bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400 border-rose-300 font-semibold text-[10px]"
        >
          Kritis
        </Badge>
      );
    case "MAJOR":
      return (
        <Badge
          variant="outline"
          className="bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400 border-orange-300 font-medium text-[10px]"
        >
          Mayor
        </Badge>
      );
    case "MINOR":
      return (
        <Badge
          variant="outline"
          className="bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border-amber-300 font-normal text-[10px]"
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
  const overallStatus = statusData?.overallStatus ?? "OPERATIONAL";

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Pusat Kontrol Status & Insiden
            </h1>
            <Badge variant="outline" className="text-xs bg-slate-100 dark:bg-slate-800">
              Admin & Ops
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Pemantauan langsung 7 komponen infrastruktur FALYZX GATEWAY, penerbitan bulletin insiden, dan
            jadwal pemeliharaan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isAdmin && (
            <Badge
              variant="outline"
              className="h-8 px-2.5 text-[11px] border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
            >
              Mode Read-Only (Akses Admin Diperlukan)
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
              className={cn("size-3.5", probeMutation.isPending && "animate-spin text-emerald-600")}
            />
            <span>{probeMutation.isPending ? "Memeriksa..." : "Uji Probe Live"}</span>
          </Button>

          <Link
            to="/status"
            target="_blank"
            className="inline-flex items-center gap-1.5 px-3 h-8 text-xs font-medium rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors"
          >
            <span>Status Page Publik</span>
            <ExternalLink className="size-3" />
          </Link>
        </div>
      </div>

      {/* KPI Overview Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card className="p-4 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Status Operasional</span>
            <Activity className="size-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-center gap-2">{getStatusBadge(overallStatus)}</div>
          <p className="mt-1 text-[11px] text-slate-400">
            {statusData?.statusHeadline ?? "Semua sistem normal"}
          </p>
        </Card>

        <Card className="p-4 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Rata-rata Latensi</span>
            <Clock className="size-4 text-sky-600" />
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {statusData?.systemMetrics.averageLatencyMs ?? 35}{" "}
            <span className="text-xs font-normal text-slate-400">ms</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">Target SLA respon &lt; 250ms</p>
        </Card>

        <Card className="p-4 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Insiden Aktif</span>
            <AlertCircle className="size-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {activeIncidents.length}
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            {activeIncidents.length === 0
              ? "Tidak ada eskalasi aktif"
              : `${activeIncidents.length} insiden membutuhkan tindakan`}
          </p>
        </Card>

        <Card className="p-4 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Pemeliharaan Terjadwal</span>
            <Wrench className="size-4 text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {scheduledMaintenances.length}
          </div>
          <p className="mt-1 text-[11px] text-slate-400">Rencana perbaikan & optimasi database</p>
        </Card>
      </div>

      {/* 7 Monitored Services Grid */}
      <Card className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-xs">
        <CardHeader className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-semibold text-slate-900 dark:text-white">
                Komponen Layanan Inti
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Pemeriksaan kesehatan real-time dari database PostgreSQL, background worker, dan
                koneksi forwarder.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-400">
                Uptime Global:{" "}
                <strong className="text-emerald-600 font-semibold">
                  {statusData?.systemMetrics.overallUptimePct ?? 99.98}%
                </strong>
              </span>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {services.map((service) => {
              const Icon = getServiceIcon(service.id);
              return (
                <div
                  key={service.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 mt-0.5">
                      <Icon className="size-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900 dark:text-white">
                          {service.name}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          ({service.responseLatencyMs}ms)
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {service.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 sm:self-center pl-11 sm:pl-0">
                    <div className="text-right hidden md:block">
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {service.uptime90DaysPct}%
                      </div>
                      <div className="text-[10px] text-slate-400">Uptime 90 Hari</div>
                    </div>
                    <div>{getStatusBadge(service.status)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Incident & Maintenance Actions Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Eskalasi Insiden & Pemeliharaan
          </h2>
          <p className="text-xs text-slate-500">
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
                className="h-8 gap-1.5 text-xs bg-rose-600 hover:bg-rose-700 text-white shadow-xs disabled:opacity-50"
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
                <DialogDescription className="text-xs text-slate-500">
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
                  className="h-8 text-xs bg-rose-600 hover:bg-rose-700 text-white"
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
                className="h-8 gap-1.5 text-xs text-slate-700 dark:text-slate-300 disabled:opacity-50"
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
                <DialogDescription className="text-xs text-slate-500">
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
                  className="h-8 text-xs bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  {maintenanceMutation.isPending ? "Menyimpan..." : "Simpan Jadwal"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Active Incidents Section */}
      <Card className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-xs">
        <CardHeader className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <AlertCircle className="size-4 text-amber-500" />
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
              <div className="size-10 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center mx-auto mb-2">
                <CheckCircle2 className="size-5" />
              </div>
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Semua Layanan Berjalan Normal
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto mt-0.5">
                Tidak ada insiden atau gangguan operasional aktif saat ini.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {activeIncidents.map((incident) => (
                <div
                  key={incident.id}
                  className="p-4 rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/20 dark:bg-amber-950/10 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-slate-900 dark:text-white">
                          {incident.title}
                        </span>
                        {getSeverityBadge(incident.severity)}
                        {getIncidentStatusBadge(incident.status)}
                      </div>
                      <p className="text-xs text-slate-500">
                        Layanan:{" "}
                        <strong className="text-slate-700 dark:text-slate-300">
                          {incident.serviceName}
                        </strong>{" "}
                        • Dimulai: {formatDateTime(incident.createdAt)}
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
                      className="h-7 text-xs font-medium self-start sm:self-auto bg-white dark:bg-slate-900"
                    >
                      Perbarui Status
                    </Button>
                  </div>

                  {/* Incident updates history */}
                  <div className="pt-2 border-t border-amber-200/40 dark:border-amber-800/30 space-y-2">
                    <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      Kronologi Pembaruan:
                    </span>
                    <div className="space-y-2">
                      {incident.updates.map((upd) => (
                        <div
                          key={upd.id}
                          className="text-xs p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-slate-200/60 dark:border-slate-800/60 space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-[11px] text-slate-700 dark:text-slate-300">
                              {getIncidentStatusBadge(upd.status)}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {formatDateTime(upd.timestamp)}
                            </span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-300">{upd.message}</p>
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
            <DialogDescription className="text-xs text-slate-500">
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
              className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {updateIncidentMutation.isPending ? "Menyimpan..." : "Simpan Pembaruan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Scheduled Maintenances Section */}
      <Card className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-xs">
        <CardHeader className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800">
          <CardTitle className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Wrench className="size-4 text-indigo-500" />
            <span>Jadwal Pemeliharaan Mendatang</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          {scheduledMaintenances.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              Tidak ada jadwal pemeliharaan mendatang.
            </p>
          ) : (
            <div className="space-y-3">
              {scheduledMaintenances.map((maint) => (
                <div
                  key={maint.id}
                  className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900 dark:text-white">
                        {maint.title}
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        {maint.serviceName}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500">{maint.description}</p>
                    <div className="flex items-center gap-2 text-[11px] text-slate-400">
                      <Clock className="size-3" />
                      <span>
                        {formatDateTime(maint.scheduledStart)} —{" "}
                        {formatDateTime(maint.scheduledEnd)}
                      </span>
                    </div>
                  </div>

                  <Badge
                    variant="outline"
                    className="self-start sm:self-center text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/30 text-xs"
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
      <Card className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-xs">
        <CardHeader className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800">
          <CardTitle className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <History className="size-4 text-slate-500" />
            <span>Riwayat Insiden Terselesaikan</span>
          </CardTitle>
          <CardDescription className="text-xs text-slate-500">
            Arsip transparansi insiden yang telah berhasil ditangani dan ditutup.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          {resolvedIncidents.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              Belum ada riwayat insiden lampau.
            </p>
          ) : (
            <div className="space-y-3">
              {resolvedIncidents.map((inc) => (
                <div
                  key={inc.id}
                  className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-800/20 space-y-2"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-xs text-slate-800 dark:text-slate-200">
                        {inc.title}
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        {inc.serviceName}
                      </Badge>
                    </div>
                    <Badge
                      variant="outline"
                      className="bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 border-emerald-200 text-[10px] self-start sm:self-auto"
                    >
                      Terselesaikan
                    </Badge>
                  </div>

                  {inc.updates[0] && (
                    <p className="text-xs text-slate-500 italic">
                      &quot;{inc.updates[0].message}&quot;
                    </p>
                  )}

                  <div className="text-[10px] text-slate-400">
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
