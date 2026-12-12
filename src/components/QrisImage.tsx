import { useEffect, useRef, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";

export function QrisImage({
  payload,
  size = 280,
  onImageReady,
}: {
  payload: string;
  size?: number;
  onImageReady?: (dataUrl: string) => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const onImageReadyRef = useRef(onImageReady);

  useEffect(() => {
    onImageReadyRef.current = onImageReady;
  }, [onImageReady]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const QRCode = (await import("qrcode")).default;
      const url = await QRCode.toDataURL(payload, {
        width: Math.max(size * 2, 600), // higher res for clean printing & download
        margin: 1,
        color: { dark: "#090d16", light: "#ffffff" },
      });
      if (active) {
        setSrc(url);
        onImageReadyRef.current?.(url);
      }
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
