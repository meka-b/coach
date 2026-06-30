import { useRef, useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { api } from "../lib/api";
import { toast } from "sonner";
import AuthImage from "./AuthImage";

export default function AvatarUploader({ user, onUpdated, size = 80 }) {
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0); // bust cache after upload

  const onPick = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      toast.error("Sadece resim yükle");
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const { data } = await api.post("/me/avatar", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      onUpdated?.(data.file_id);
      setVersion((v) => v + 1);
      toast.success("Profil resmi güncellendi");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Yükleme başarısız");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative inline-block group" style={{ width: size, height: size }}>
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={busy}
        className="w-full h-full border-2 border-black rounded-2xl bg-[#FFE600] overflow-hidden flex items-center justify-center shadow-neo-sm hover-press font-heading text-2xl font-black"
        data-testid="avatar-uploader"
      >
        {user?.avatar_file_id ? (
          <AuthImage
            key={`${user.avatar_file_id}-${version}`}
            fileId={user.avatar_file_id}
            alt="avatar"
            className="w-full h-full object-cover"
            fallback={user?.full_name?.[0] || "?"}
          />
        ) : (
          user?.full_name?.[0] || "?"
        )}
        <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity rounded-2xl flex items-center justify-center">
          {busy ? (
            <Loader2 className="w-5 h-5 text-white animate-spin" />
          ) : (
            <Camera className="w-5 h-5 text-white" />
          )}
        </span>
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={onPick}
        data-testid="avatar-file-input"
      />
    </div>
  );
}
