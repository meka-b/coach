import { useEffect, useState } from "react";
import { API } from "../lib/api";

/**
 * AuthImage — renders an <img> tag that fetches a protected file via
 * fetch (with Bearer token) and exposes a blob URL. Handles cleanup.
 */
export default function AuthImage({
  fileId,
  alt = "",
  className = "",
  fallback = null,
  ...rest
}) {
  const [src, setSrc] = useState(null);

  useEffect(() => {
    if (!fileId) {
      setSrc(null);
      return;
    }
    let cancelled = false;
    let blobUrl = null;
    (async () => {
      try {
        const token = localStorage.getItem("ek_token");
        const res = await fetch(`${API}/files/${fileId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error("fail");
        const blob = await res.blob();
        blobUrl = URL.createObjectURL(blob);
        if (!cancelled) setSrc(blobUrl);
      } catch {
        if (!cancelled) setSrc(null);
      }
    })();
    return () => {
      cancelled = true;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [fileId]);

  if (!src) return fallback;
  return <img src={src} alt={alt} className={className} {...rest} />;
}
