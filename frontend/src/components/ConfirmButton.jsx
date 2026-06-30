import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./ui/alert-dialog";

/**
 * ConfirmButton — renders any button-like trigger; when clicked, opens a themed
 * confirm dialog. Calls onConfirm() when the user confirms.
 *
 * Props:
 *  - children: ReactNode (trigger content)
 *  - className: trigger button className
 *  - title, description, confirmLabel, cancelLabel
 *  - onConfirm: () => Promise|void
 *  - testId: data-testid for the trigger button
 *  - confirmTestId: data-testid for the confirm action
 */
export default function ConfirmButton({
  children,
  className = "",
  title = "Emin misin?",
  description = "Bu işlem geri alınamaz.",
  confirmLabel = "Sil",
  cancelLabel = "İptal",
  onConfirm,
  testId,
  confirmTestId,
  disabled = false,
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onConfirm?.();
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className}
        data-testid={testId}
        disabled={disabled}
      >
        {children}
      </button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent className="border-2 border-black rounded-2xl bg-white shadow-neo-lg max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-heading text-2xl font-black">
              {title}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-zinc-700">
              {description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel
              className="border-2 border-black rounded-lg bg-white hover-press shadow-neo-sm font-bold mt-0"
              data-testid="confirm-cancel"
            >
              {cancelLabel}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleConfirm();
              }}
              disabled={busy}
              className="border-2 border-black rounded-lg bg-[#FF4444] text-white hover:bg-[#FF4444] hover-press shadow-neo font-bold disabled:opacity-60"
              data-testid={confirmTestId || "confirm-action"}
            >
              {busy ? "..." : confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
