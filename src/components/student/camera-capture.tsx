"use client";
/**
 * In-page camera. There is deliberately NO <input type="file">: the only way
 * to produce a photo here is to point the live camera at the sheet. Frames
 * are drawn to a canvas and encoded as JPEG in the browser.
 */
import { ArrowCounterClockwise, Check, X } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export function CameraCapture({ title, onCapture, onClose }: { title: string; onCapture: (b: Blob) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null);
  const [flash, setFlash] = useState(false);

  const stop = useCallback(() => {
    for (const t of streamRef.current?.getTracks() ?? []) t.stop();
    streamRef.current = null;
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError("The camera needs a secure (https) connection. Ask your teacher to open LabLedger over https.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      setError(
        name === "NotAllowedError"
          ? "Camera access was blocked. Allow the camera for this site in your browser settings, then try again."
          : "Couldn't start the camera. Close other apps using it and try again.",
      );
    }
  }, []);

  useEffect(() => {
    void start();
    return stop;
  }, [start, stop]);

  useEffect(
    () => () => {
      if (shot) URL.revokeObjectURL(shot.url);
    },
    [shot],
  );

  const capture = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const scale = Math.min(1, 1800 / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(v.videoWidth * scale);
    c.height = Math.round(v.videoHeight * scale);
    c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
    setFlash(true);
    setTimeout(() => setFlash(false), 180);
    navigator.vibrate?.(30);
    c.toBlob((b) => b && setShot({ blob: b, url: URL.createObjectURL(b) }), "image/jpeg", 0.88);
  };

  return (
    <motion.div
      role="dialog"
      aria-modal
      aria-label={title}
      data-open
      className="fixed inset-0 z-[70] flex flex-col bg-ink text-paper-light"
      initial={{ y: "100%" }}
      animate={{ y: 0 }}
      exit={{ y: "100%" }}
      transition={{ type: "spring", stiffness: 260, damping: 30 }}
    >
      <header className="flex items-center justify-between px-4 pb-3 pt-[max(env(safe-area-inset-top),1rem)]">
        <button
          type="button"
          onClick={() => (stop(), onClose())}
          className="flex size-11 cursor-pointer items-center justify-center rounded-full bg-white/10"
          aria-label="Close camera"
        >
          <X size={22} weight="bold" />
        </button>
        <p className="font-display text-lg font-semibold">{title}</p>
        <span className="size-11" />
      </header>

      <div className="relative flex-1 overflow-hidden">
        <video ref={videoRef} playsInline muted className="absolute inset-0 size-full object-cover" />
        {!shot && !error && (
          <div aria-hidden className="pointer-events-none absolute inset-[8%_10%] rounded-2xl border border-dashed border-marker/80">
            <span className="absolute -top-8 left-0 text-sm text-marker">fit the whole sheet, mark and lab number visible</span>
          </div>
        )}
        <AnimatePresence>
          {shot && (
            <motion.img
              key={shot.url}
              src={shot.url}
              alt="Captured sheet"
              className="absolute inset-0 size-full bg-ink object-contain"
              initial={{ scale: 1.08, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
            />
          )}
        </AnimatePresence>
        {flash && <div className="absolute inset-0 bg-white" />}
        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 p-8 text-center">
            <p className="text-lg font-bold text-marker">The camera isn&apos;t available</p>
            <p className="max-w-xs text-paper-light/85">{error}</p>
            <Button variant="secondary" onClick={() => void start()}>
              Try again
            </Button>
          </div>
        )}
      </div>

      <footer className="flex items-center justify-center gap-10 px-6 pb-[max(env(safe-area-inset-bottom),1.5rem)] pt-5">
        {shot ? (
          <>
            <Button variant="outline" size="lg" onClick={() => setShot(null)}>
              <ArrowCounterClockwise weight="bold" /> Retake
            </Button>
            <Button
              variant="secondary"
              size="lg"
              onClick={() => {
                stop();
                onCapture(shot.blob);
              }}
            >
              <Check weight="bold" /> Use photo
            </Button>
          </>
        ) : (
          <button
            type="button"
            onClick={capture}
            disabled={Boolean(error)}
            aria-label="Take photo"
            className="group relative size-20 cursor-pointer rounded-full border-4 border-paper-light disabled:opacity-40"
          >
            <span className="absolute inset-1.5 rounded-full bg-paper-light transition-transform duration-150 group-active:scale-90" />
          </button>
        )}
      </footer>
    </motion.div>
  );
}
