import { useRef, useState } from "react";
import { Mic, Square, Loader2 } from "lucide-react";
import { api } from "../lib/api";
import { toast } from "sonner";

export default function VoiceRecorder({ onTranscript, disabled }) {
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const mediaRecRef = useRef(null);
  const chunksRef = useRef([]);

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream, { mimeType: "audio/webm" });
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        if (blob.size === 0) {
          setBusy(false);
          return;
        }
        const fd = new FormData();
        fd.append("audio", blob, "recording.webm");
        try {
          const { data } = await api.post("/voice/transcribe", fd, {
            headers: { "Content-Type": "multipart/form-data" },
          });
          if (data.text) onTranscript(data.text);
          else toast.error("Ses tanınamadı");
        } catch (err) {
          toast.error(err.response?.data?.detail || "Ses tanıma başarısız");
        } finally {
          setBusy(false);
        }
      };
      mr.start();
      mediaRecRef.current = mr;
      setRecording(true);
    } catch (err) {
      toast.error("Mikrofon izni gerekiyor");
    }
  };

  const stop = () => {
    if (mediaRecRef.current && recording) {
      setBusy(true);
      mediaRecRef.current.stop();
      setRecording(false);
    }
  };

  return (
    <button
      type="button"
      onClick={recording ? stop : start}
      disabled={disabled || busy}
      title={recording ? "Kaydı durdur" : "Sesli soru sor"}
      className={`border-2 border-black rounded-lg px-3 py-3 shadow-neo-sm hover-press disabled:opacity-60 flex items-center justify-center transition-all ${
        recording ? "bg-[#FF4444] text-white animate-pulse" : "bg-white"
      }`}
      data-testid="voice-record-button"
    >
      {busy ? (
        <Loader2 className="w-4 h-4 animate-spin" />
      ) : recording ? (
        <Square className="w-4 h-4" />
      ) : (
        <Mic className="w-4 h-4" />
      )}
    </button>
  );
}
