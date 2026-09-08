import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";

export function QrisImage({ payload, size = 280 }: { payload: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const QRCode = (await import("qrcode")).default;
      const url = await QRCode.toDataURL(payload, {
        width: size,
        margin: 1,
        color: { dark: "#0d1f1c", light: "#ffffff" },
      });
      if (active) setSrc(url);
    })();
    return () => {
      active = false;
    };
  }, [payload, size]);

  if (!src) return <Skeleton className="rounded-2xl" style={{ width: size, height: size }} />;

  return (
    <img
      src={src}
      alt="Kode QRIS pembayaran"
      width={size}
      height={size}
      className="rounded-2xl bg-white p-3"
    />
  );
}
