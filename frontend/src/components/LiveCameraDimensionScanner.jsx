import React, { useEffect, useRef, useState } from "react";
import { Camera, Sparkles, CheckCircle2, AlertCircle, X } from "lucide-react";
import { api } from "../utils/api";

function analyzeGrayFrame(canvas, video, prevGrayRef) {
  const w = 160;
  const h = 120;
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h).data;

  const total = w * h;
  const gray = new Uint8Array(total);
  let lumaSum = 0;

  for (let i = 0, p = 0; i < total; i++, p += 4) {
    const g = Math.round(0.299 * img[p] + 0.587 * img[p + 1] + 0.114 * img[p + 2]);
    gray[i] = g;
    lumaSum += g;
  }

  const avgLuma = lumaSum / total;

  // Center-weighted edge sharpness + motion stability
  let sharpnessSum = 0;
  let sharpnessCount = 0;
  let diffSum = 0;
  const prev = prevGrayRef.current;

  for (let y = 12; y < h - 12; y += 2) {
    for (let x = 16; x < w - 16; x += 2) {
      const idx = y * w + x;
      const gx = Math.abs(gray[idx + 1] - gray[idx - 1]);
      const gy = Math.abs(gray[idx + w] - gray[idx - w]);
      sharpnessSum += gx + gy;
      sharpnessCount++;
      if (prev) {
        diffSum += Math.abs(gray[idx] - prev[idx]);
      }
    }
  }

  prevGrayRef.current = gray;

  const avgSharpness = sharpnessCount > 0 ? sharpnessSum / sharpnessCount : 0;
  const motionDiff = prev ? diffSum / Math.max(sharpnessCount, 1) : 999;

  return {
    avgLuma,
    avgSharpness,
    motionDiff,
    lightingOk: avgLuma >= 42 && avgLuma <= 232,
    focusOk: avgSharpness >= 6.5,
    steadyOk: motionDiff <= 14.5,
  };
}

function captureSnapshot(video, maxDim = 1280) {
  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  const scale = Math.min(1, maxDim / Math.max(vw, vh));
  const cw = Math.max(1, Math.round(vw * scale));
  const ch = Math.max(1, Math.round(vh * scale));
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(video, 0, 0, cw, ch);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  return {
    dataUrl,
    base64: dataUrl.split(",")[1] || "",
    mimeType: "image/jpeg",
  };
}

export default function LiveCameraDimensionScanner({ isOpen, onClose, onDetected }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const analyzeCanvasRef = useRef(null);
  const prevGrayRef = useRef(null);
  const lockCountRef = useRef(0);
  const detectingRef = useRef(false);
  const cooldownUntilRef = useRef(0);
  const stoppedRef = useRef(false);

  const [cameraError, setCameraError] = useState("");
  const [statusText, setStatusText] = useState("Initializing live camera...");
  const [metrics, setMetrics] = useState({
    lightingOk: false,
    focusOk: false,
    steadyOk: false,
    lockPct: 0,
  });
  const [isPredicting, setIsPredicting] = useState(false);

  const stopCamera = () => {
    stoppedRef.current = true;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }

    stoppedRef.current = false;
    detectingRef.current = false;
    lockCountRef.current = 0;
    prevGrayRef.current = null;
    cooldownUntilRef.current = Date.now() + 900;
    setCameraError("");
    setIsPredicting(false);
    setMetrics({ lightingOk: false, focusOk: false, steadyOk: false, lockPct: 0 });
    setStatusText("Starting camera & calibrating with environment...");

    let intervalId = null;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Camera API is not supported in this browser or context (requires HTTPS/localhost).");
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (stoppedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        if (!analyzeCanvasRef.current) {
          analyzeCanvasRef.current = document.createElement("canvas");
        }

        setStatusText("Center parcel inside frame & hold steady...");

        intervalId = setInterval(async () => {
          if (stoppedRef.current || detectingRef.current) return;
          const video = videoRef.current;
          if (!video || video.readyState < 2 || !video.videoWidth) return;

          if (Date.now() < cooldownUntilRef.current) return;

          const m = analyzeGrayFrame(analyzeCanvasRef.current, video, prevGrayRef);

          const allReady = m.lightingOk && m.focusOk && m.steadyOk;
          if (allReady) {
            lockCountRef.current = Math.min(4, lockCountRef.current + 1);
          } else {
            lockCountRef.current = Math.max(0, lockCountRef.current - 1);
          }

          const lockPct = Math.round((lockCountRef.current / 4) * 100);
          setMetrics({
            lightingOk: m.lightingOk,
            focusOk: m.focusOk,
            steadyOk: m.steadyOk,
            lockPct,
          });

          if (!m.lightingOk) {
            setStatusText(
              m.avgLuma < 42
                ? "Environment too dark — point toward brighter light"
                : "Too much glare/exposure — adjust camera angle"
            );
          } else if (!m.focusOk) {
            setStatusText("Adjusting focus & framing around parcel...");
          } else if (!m.steadyOk) {
            setStatusText("Hold device steady to lock environment...");
          } else if (lockCountRef.current < 4) {
            setStatusText(`Environment aligned (${lockPct}%) — keep steady...`);
          }

          if (lockCountRef.current >= 4) {
            detectingRef.current = true;
            setIsPredicting(true);
            setStatusText("Locked! Measuring dimensions automatically...");

            try {
              const snap = captureSnapshot(video);
              const res = await api.detectOrderDimensions({
                imageBase64: snap.base64,
                mimeType: snap.mimeType,
                strictLiveCheck: true,
              });

              if (stoppedRef.current) return;

              if (res?.success && res.data?.environmentReady) {
                stopCamera();
                onDetected({
                  ...res.data,
                  snapshotDataUrl: snap.dataUrl,
                });
                return;
              }

              lockCountRef.current = 0;
              cooldownUntilRef.current = Date.now() + 1400;
              setStatusText(
                res?.data?.alignmentHint ||
                  "Parcel edges not clearly visible — adjust framing & hold steady"
              );
            } catch (err) {
              if (!stoppedRef.current) {
                lockCountRef.current = 0;
                cooldownUntilRef.current = Date.now() + 1800;
                setStatusText(err.message || "Retrying calibration...");
              }
            } finally {
              detectingRef.current = false;
              if (!stoppedRef.current) {
                setIsPredicting(false);
              }
            }
          }
        }, 260);
      } catch (err) {
        setCameraError(
          err?.message || "Camera permission denied. Please allow camera access and try again."
        );
      }
    }

    start();

    return () => {
      if (intervalId) clearInterval(intervalId);
      stopCamera();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 2000 }}
      onClick={() => {
        stopCamera();
        onClose();
      }}
    >
      <div
        className="modal-content"
        style={{ maxWidth: "560px", overflow: "hidden" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <span className="modal-title" style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
            <Camera size={18} className="text-primary" /> Live Camera Parcel Dimension Scanner
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-icon"
            onClick={() => {
              stopCamera();
              onClose();
            }}
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "12px" }}>
          {cameraError ? (
            <div className="auth-error" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <AlertCircle size={16} />
              <span>{cameraError}</span>
            </div>
          ) : (
            <>
              <div
                style={{
                  position: "relative",
                  width: "100%",
                  aspectRatio: "4 / 3",
                  backgroundColor: "#0f172a",
                  borderRadius: "var(--radius-md)",
                  overflow: "hidden",
                }}
              >
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                />

                {/* Framing Reticle */}
                <div
                  style={{
                    position: "absolute",
                    inset: "12%",
                    border: `2px dashed ${
                      isPredicting || metrics.lockPct >= 75 ? "#10b981" : "rgba(255,255,255,0.75)"
                    }`,
                    borderRadius: "10px",
                    boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.28)",
                    pointerEvents: "none",
                    transition: "border-color 0.2s",
                  }}
                />

                {/* Top Environment HUD Badges */}
                <div
                  style={{
                    position: "absolute",
                    top: "10px",
                    left: "10px",
                    right: "10px",
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "6px",
                    flexWrap: "wrap",
                    pointerEvents: "none",
                  }}
                >
                  <span
                    style={{
                      fontSize: "0.7rem",
                      fontWeight: "700",
                      padding: "4px 8px",
                      borderRadius: "12px",
                      backgroundColor: "rgba(15,23,42,0.75)",
                      color: metrics.lightingOk ? "#34d399" : "#fbbf24",
                    }}
                  >
                    {metrics.lightingOk ? "✓ Lighting" : "… Lighting"}
                  </span>
                  <span
                    style={{
                      fontSize: "0.7rem",
                      fontWeight: "700",
                      padding: "4px 8px",
                      borderRadius: "12px",
                      backgroundColor: "rgba(15,23,42,0.75)",
                      color: metrics.focusOk ? "#34d399" : "#fbbf24",
                    }}
                  >
                    {metrics.focusOk ? "✓ Sharp Focus" : "… Focusing"}
                  </span>
                  <span
                    style={{
                      fontSize: "0.7rem",
                      fontWeight: "700",
                      padding: "4px 8px",
                      borderRadius: "12px",
                      backgroundColor: "rgba(15,23,42,0.75)",
                      color: metrics.steadyOk ? "#34d399" : "#fbbf24",
                    }}
                  >
                    {metrics.steadyOk ? "✓ Steady" : "… Hold Steady"}
                  </span>
                </div>

                {/* Bottom live guidance bar */}
                <div
                  style={{
                    position: "absolute",
                    bottom: "10px",
                    left: "10px",
                    right: "10px",
                    padding: "8px 12px",
                    borderRadius: "8px",
                    backgroundColor: "rgba(15, 23, 42, 0.82)",
                    color: "#ffffff",
                    fontSize: "0.76rem",
                    fontWeight: "600",
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    pointerEvents: "none",
                  }}
                >
                  {isPredicting ? (
                    <Sparkles size={15} style={{ color: "#34d399", flexShrink: 0 }} />
                  ) : metrics.lockPct >= 75 ? (
                    <CheckCircle2 size={15} style={{ color: "#34d399", flexShrink: 0 }} />
                  ) : (
                    <Camera size={15} style={{ color: "#93c5fd", flexShrink: 0 }} />
                  )}
                  <span style={{ flex: 1 }}>{statusText}</span>
                  <span style={{ fontSize: "0.7rem", color: "#93c5fd", fontWeight: "800" }}>
                    {isPredicting ? "Auto..." : `${metrics.lockPct}%`}
                  </span>
                </div>
              </div>

              {/* Lock Progress Bar */}
              <div
                style={{
                  height: "6px",
                  width: "100%",
                  backgroundColor: "var(--border)",
                  borderRadius: "99px",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${isPredicting ? 100 : metrics.lockPct}%`,
                    backgroundColor: isPredicting ? "#10b981" : "var(--primary)",
                    transition: "width 0.2s ease",
                  }}
                />
              </div>
              <p style={{ fontSize: "0.72rem", color: "var(--text-muted)", margin: 0, textAlign: "center" }}>
                Camera automatically detects parcel dimensions once lighting, focus & framing adjust, then stops automatically.
              </p>
            </>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              stopCamera();
              onClose();
            }}
          >
            Stop Camera
          </button>
        </div>
      </div>
    </div>
  );
}
