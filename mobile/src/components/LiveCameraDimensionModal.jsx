import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ActivityIndicator,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Camera, Sparkles, X } from "lucide-react-native";
import { api } from "../utils/api";

export default function LiveCameraDimensionModal({
  visible,
  theme,
  onClose,
  onDetected,
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraReady, setCameraReady] = useState(false);
  const [statusText, setStatusText] = useState(
    "Initializing live camera & adjusting to environment..."
  );
  const [isPredicting, setIsPredicting] = useState(false);
  const [lockProgress, setLockProgress] = useState(0);

  const cameraRef = useRef(null);
  const stoppedRef = useRef(false);
  const scanningRef = useRef(false);
  const webVideoRef = useRef(null);
  const webStreamRef = useRef(null);

  const stopCameraTracks = () => {
    stoppedRef.current = true;
    if (webStreamRef.current) {
      webStreamRef.current.getTracks().forEach((t) => t.stop());
      webStreamRef.current = null;
    }
    if (webVideoRef.current) {
      webVideoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    if (!visible) {
      stopCameraTracks();
      setCameraReady(false);
      setIsPredicting(false);
      setLockProgress(0);
      return;
    }

    stoppedRef.current = false;
    scanningRef.current = false;
    setIsPredicting(false);
    setLockProgress(0);
    setStatusText("Calibrating camera & lighting...");

    if (Platform.OS === "web") {
      let timer = null;
      let prevGray = null;
      let lockCount = 0;
      let cooldownUntil = Date.now() + 900;
      const canvas = document.createElement("canvas");

      async function startWebCamera() {
        if (!navigator.mediaDevices?.getUserMedia) {
          setStatusText("Camera unavailable in this browser.");
          return;
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
            audio: false,
          });
          if (stoppedRef.current) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          webStreamRef.current = stream;
          if (webVideoRef.current) {
            webVideoRef.current.srcObject = stream;
            await webVideoRef.current.play().catch(() => {});
          }
          setStatusText("Point camera at parcel & hold steady...");

          timer = setInterval(async () => {
            if (stoppedRef.current || scanningRef.current) return;
            const v = webVideoRef.current;
            if (!v || v.readyState < 2 || !v.videoWidth) return;
            if (Date.now() < cooldownUntil) return;

            const w = 160;
            const h = 120;
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            ctx.drawImage(v, 0, 0, w, h);
            const img = ctx.getImageData(0, 0, w, h).data;
            const gray = new Uint8Array(w * h);
            let luma = 0;
            for (let i = 0, p = 0; i < w * h; i++, p += 4) {
              const g = Math.round(0.299 * img[p] + 0.587 * img[p + 1] + 0.114 * img[p + 2]);
              gray[i] = g;
              luma += g;
            }
            const avgLuma = luma / (w * h);

            let sharp = 0;
            let diff = 0;
            let count = 0;
            for (let y = 12; y < h - 12; y += 2) {
              for (let x = 16; x < w - 16; x += 2) {
                const idx = y * w + x;
                sharp += Math.abs(gray[idx + 1] - gray[idx - 1]) + Math.abs(gray[idx + w] - gray[idx - w]);
                if (prevGray) diff += Math.abs(gray[idx] - prevGray[idx]);
                count++;
              }
            }
            prevGray = gray;
            const avgSharp = sharp / Math.max(count, 1);
            const mad = prevGray ? diff / Math.max(count, 1) : 999;

            const ready = avgLuma >= 42 && avgLuma <= 232 && avgSharp >= 6.5 && mad <= 14.5;
            lockCount = ready ? Math.min(4, lockCount + 1) : Math.max(0, lockCount - 1);
            const pct = Math.round((lockCount / 4) * 100);
            setLockProgress(pct);

            if (avgLuma < 42) setStatusText("Too dark — increase lighting around parcel");
            else if (avgSharp < 6.5) setStatusText("Focusing on parcel edges...");
            else if (mad > 14.5) setStatusText("Hold steady to lock environment...");
            else if (lockCount < 4) setStatusText(`Adjusting with environment (${pct}%)...`);

            if (lockCount >= 4) {
              scanningRef.current = true;
              setIsPredicting(true);
              setStatusText("Environment locked! Predicting dimensions...");
              try {
                const snapCanvas = document.createElement("canvas");
                const scale = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
                snapCanvas.width = Math.round(v.videoWidth * scale);
                snapCanvas.height = Math.round(v.videoHeight * scale);
                snapCanvas.getContext("2d").drawImage(v, 0, 0, snapCanvas.width, snapCanvas.height);
                const dataUrl = snapCanvas.toDataURL("image/jpeg", 0.85);
                const base64 = dataUrl.split(",")[1] || "";

                const res = await api.detectOrderDimensions({
                  imageBase64: base64,
                  mimeType: "image/jpeg",
                  strictLiveCheck: true,
                });
                if (stoppedRef.current) return;
                if (res?.success && res.data?.environmentReady) {
                  stopCameraTracks();
                  onDetected({ ...res.data, snapshotUri: dataUrl });
                  return;
                }
                lockCount = 0;
                cooldownUntil = Date.now() + 1400;
                setStatusText(res?.data?.alignmentHint || "Center full parcel in frame");
              } catch (err) {
                lockCount = 0;
                cooldownUntil = Date.now() + 1800;
                setStatusText(err.message || "Retrying calibration...");
              } finally {
                scanningRef.current = false;
                if (!stoppedRef.current) setIsPredicting(false);
              }
            }
          }, 260);
        } catch (err) {
          setStatusText(err?.message || "Camera permission denied.");
        }
      }

      startWebCamera();
      return () => {
        if (timer) clearInterval(timer);
        stopCameraTracks();
      };
    }

    // Native (iOS / Android) permission request
    if (permission && !permission.granted && permission.canAskAgain) {
      requestPermission();
    }
    return () => {
      stopCameraTracks();
    };
  }, [visible]);

  // Native auto-calibration + periodic vision capture loop
  useEffect(() => {
    if (!visible || Platform.OS === "web" || !permission?.granted || !cameraReady) {
      return;
    }

    let step = 0;
    setStatusText("Point camera at parcel & hold steady...");

    const intervalId = setInterval(async () => {
      if (stoppedRef.current || scanningRef.current || !cameraRef.current) return;

      step++;
      if (step === 1) {
        setLockProgress(50);
        setStatusText("Calibrating exposure & focus...");
        return;
      }

      setLockProgress(100);
      scanningRef.current = true;
      setIsPredicting(true);
      setStatusText("Environment aligned! Predicting parcel dimensions...");

      try {
        const photo = await cameraRef.current.takePictureAsync({
          quality: 0.5,
          base64: true,
          skipProcessing: true,
          shutterSound: false,
        });

        if (stoppedRef.current) return;
        if (!photo?.base64) {
          throw new Error("Could not capture camera frame.");
        }

        const res = await api.detectOrderDimensions({
          imageBase64: photo.base64,
          mimeType: "image/jpeg",
          strictLiveCheck: true,
        });

        if (stoppedRef.current) return;

        if (res?.success && res.data?.environmentReady) {
          stopCameraTracks();
          onDetected({
            ...res.data,
            snapshotUri: photo.uri,
          });
          return;
        }

        setLockProgress(25);
        setStatusText(
          res?.data?.alignmentHint || "Move slightly so entire parcel fits inside reticle"
        );
      } catch (err) {
        if (!stoppedRef.current) {
          setLockProgress(20);
          setStatusText(err?.message || "Hold steady, recalibrating...");
        }
      } finally {
        scanningRef.current = false;
        if (!stoppedRef.current) {
          setIsPredicting(false);
        }
      }
    }, 1500);

    return () => clearInterval(intervalId);
  }, [visible, permission?.granted, cameraReady]);

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        stopCameraTracks();
        onClose();
      }}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: theme.border }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Camera size={17} color={theme.primary} />
              <Text style={[styles.title, { color: theme.textPrimary }]}>
                Live Camera Parcel Scanner
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                stopCameraTracks();
                onClose();
              }}
            >
              <X size={18} color={theme.textMuted} />
            </TouchableOpacity>
          </View>

          <View style={{ padding: 14, gap: 10 }}>
            {Platform.OS !== "web" && !permission?.granted ? (
              <View style={{ paddingVertical: 28, alignItems: "center", gap: 12 }}>
                <Text style={{ color: theme.textSecondary, textAlign: "center", fontSize: 13 }}>
                  Camera permission is required to scan parcel dimensions in real time.
                </Text>
                <TouchableOpacity
                  style={[styles.btn, { backgroundColor: theme.primary }]}
                  onPress={requestPermission}
                >
                  <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 12 }}>
                    Grant Camera Permission
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <View style={styles.viewport}>
                  {Platform.OS === "web" ? (
                    <video
                      ref={webVideoRef}
                      autoPlay
                      playsInline
                      muted
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  ) : (
                    <CameraView
                      ref={cameraRef}
                      style={{ flex: 1 }}
                      facing="back"
                      onCameraReady={() => setCameraReady(true)}
                    />
                  )}

                  {/* Framing Reticle */}
                  <View
                    pointerEvents="none"
                    style={[
                      styles.reticle,
                      {
                        borderColor:
                          isPredicting || lockProgress >= 75
                            ? "#10b981"
                            : "rgba(255,255,255,0.75)",
                      },
                    ]}
                  />

                  {/* Status Overlay */}
                  <View pointerEvents="none" style={styles.hudBar}>
                    {isPredicting ? (
                      <ActivityIndicator size="small" color="#34d399" />
                    ) : (
                      <Sparkles size={14} color="#93c5fd" />
                    )}
                    <Text style={styles.hudText} numberOfLines={2}>
                      {statusText}
                    </Text>
                    <Text style={styles.hudPct}>
                      {isPredicting ? "Auto..." : `${lockProgress}%`}
                    </Text>
                  </View>
                </View>

                <View style={[styles.progressBg, { backgroundColor: theme.border }]}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${isPredicting ? 100 : lockProgress}%`,
                        backgroundColor: isPredicting ? "#10b981" : theme.primary,
                      },
                    ]}
                  />
                </View>

                <Text style={{ fontSize: 11, color: theme.textMuted, textAlign: "center" }}>
                  Scanner adjusts to lighting & focus automatically, predicts dimensions, and stops the camera automatically.
                </Text>
              </>
            )}
          </View>

          <View style={[styles.footer, { borderTopColor: theme.border }]}>
            <TouchableOpacity
              style={[
                styles.stopBtn,
                { backgroundColor: theme.bgApp, borderColor: theme.border },
              ]}
              onPress={() => {
                stopCameraTracks();
                onClose();
              }}
            >
              <Text style={{ color: theme.textSecondary, fontWeight: "700", fontSize: 12 }}>
                Stop Camera
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.72)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  card: {
    width: "100%",
    maxWidth: 480,
    borderRadius: 10,
    borderWidth: 1,
    overflow: "hidden",
  },
  header: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: { fontSize: 14, fontWeight: "800" },
  viewport: {
    width: "100%",
    height: 300,
    backgroundColor: "#0f172a",
    borderRadius: 8,
    overflow: "hidden",
    position: "relative",
  },
  reticle: {
    position: "absolute",
    top: "14%",
    bottom: "20%",
    left: "14%",
    right: "14%",
    borderWidth: 2,
    borderStyle: "dashed",
    borderRadius: 10,
  },
  hudBar: {
    position: "absolute",
    bottom: 10,
    left: 10,
    right: 10,
    backgroundColor: "rgba(15, 23, 42, 0.85)",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  hudText: { color: "#ffffff", fontSize: 11, fontWeight: "600", flex: 1 },
  hudPct: { color: "#93c5fd", fontSize: 11, fontWeight: "800" },
  progressBg: { height: 6, borderRadius: 99, overflow: "hidden" },
  progressFill: { height: "100%" },
  footer: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    alignItems: "flex-end",
  },
  stopBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
  },
  btn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 6,
  },
});
