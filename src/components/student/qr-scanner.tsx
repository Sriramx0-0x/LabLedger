"use client";
/**
 * Scan the lab QR from inside LabLedger, using the browser's built-in
 * Barcode Detection API (no library). Only LabLedger lab links are followed;
 * anything else just shows a note. Esc / the close button stop the camera.
 */
import { X } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { haptic, labScanUrl, qrDetector } from "@/lib/device";

export function QrScanner({ onClose }: { onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [note, setNote] = useState<string | null>(null);
  const [found, setFound] = useState(false);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let dead = false;
    let last = 0;
    let wrongShown = 0;
    close.current?.focus();
    void (async () => {
      const detector = await qrDetector();
      if (!detector) return setNote("This browser can't read QR codes. Use your phone's camera app instead.");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      } catch {
        return setNote("Camera blocked. Allow camera access for this site, then try again.");
      }
      if (dead) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      const v = video.current;
      if (!v) return;
      v.srcObject = stream;
      await v.play().catch(() => undefined);
      const tick = async (t: number) => {
        if (dead) return;
        // ~8 reads a second is plenty and keeps the phone cool
        if (t - last > 120 && v.readyState >= 2) {
          last = t;
          try {
            const codes = await detector.detect(v);
            for (const c of codes) {
              const url = labScanUrl(c.rawValue);
              if (url) {
                setFound(true);
                haptic("success");
                for (const tr of stream?.getTracks() ?? []) tr.stop();
                window.location.assign(url);
                return;
              }
              if (t - wrongShown > 2500) {
                wrongShown = t;
                haptic("warn");
                setNote("That isn't a LabLedger lab QR. Point at the code on the lab screen.");
              }
            }
          } catch {
            /* a frame the detector couldn't read: keep going */
          }
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    })();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", esc);
      for (const t of stream?.getTracks() ?? []) t.stop();
    };
  }, [onClose]);

  return createPortal(
    <div role="dialog" aria-modal aria-label="Scan the lab QR" className="fixed inset-0 z-[90] flex flex-col bg-ink text-paper-light">
      <video ref={video} className="absolute inset-0 size-full object-cover" playsInline muted aria-hidden />
      {/* viewfinder */}
      <div className="relative flex flex-1 items-center justify-center">
        <motion.div
          aria-hidden
          initial={{ scale: 1.15, opacity: 0 }}
          animate={{ scale: found ? 0.92 : 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 200, damping: 18 }}
          className="relative size-[min(70vw,300px)] rounded-3xl shadow-[0_0_0_100vmax_rgb(31_26_20/.55)]"
        >
          {[
            "left-0 top-0 border-l-4 border-t-4 rounded-tl-3xl",
            "right-0 top-0 border-r-4 border-t-4 rounded-tr-3xl",
            "bottom-0 left-0 border-b-4 border-l-4 rounded-bl-3xl",
            "bottom-0 right-0 border-b-4 border-r-4 rounded-br-3xl",
          ].map((c) => (
            <span key={c} className={`absolute size-12 ${c} ${found ? "border-moss" : "border-marker"}`} />
          ))}
        </motion.div>
      </div>
      <div className="relative px-6 pb-10 text-center">
        <p className="text-lg font-semibold text-marker">
          {found ? "Found it. Checking you in…" : "Point your camera at the QR code on the lab screen"}
        </p>
        {note && <p className="mx-auto mt-2 max-w-xs text-sm text-paper-light/85">{note}</p>}
      </div>
      <button
        ref={close}
        type="button"
        onClick={onClose}
        aria-label="Close the scanner"
        className="absolute right-4 top-4 flex size-11 cursor-pointer items-center justify-center rounded-full border border-paper-light/70 bg-ink/60"
      >
        <X weight="bold" size={20} />
      </button>
    </div>,
    document.body,
  );
}
