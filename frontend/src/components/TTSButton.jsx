import { useRef, useState } from "react";
import { Volume2, Pause, Loader2 } from "lucide-react";
import { API } from "../lib/api";
import { toast } from "sonner";

export default function TTSButton({ text }) {
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef(null);

  const play = async () => {
    if (playing && audioRef.current) {
      audioRef.current.pause();
      setPlaying(false);
      return;
    }
    if (audioRef.current?.src) {
      audioRef.current.play();
      setPlaying(true);
      return;
    }
    setBusy(true);
    try {
      const token = localStorage.getItem("ek_token");
      const res = await fetch(`${API}/voice/tts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text, voice: "nova" }),
      });
      if (!res.ok) throw new Error("TTS failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.onended = () => setPlaying(false);
      audio.onpause = () => setPlaying(false);
      audioRef.current = audio;
      await audio.play();
      setPlaying(true);
    } catch (err) {
      toast.error("Sesli okuma başarısız");
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={play}
      disabled={busy}
      title="Sesli dinle"
      className="text-zinc-700 hover:text-black inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50"
      data-testid="tts-button"
    >
      {busy ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : playing ? (
        <Pause className="w-3.5 h-3.5" />
      ) : (
        <Volume2 className="w-3.5 h-3.5" />
      )}
      {playing ? "Duraklat" : "Dinle"}
    </button>
  );
}
