import {
    OBJECT_TYPE_BASE_PRICES,
    normalizeObjectType
} from "./aiPricing.service.js";

const OBJECT_TYPE_OPTIONS = Object.keys(OBJECT_TYPE_BASE_PRICES);

const clamp = (val, fallback, min, max) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.round(Math.min(max, Math.max(min, n)) * 10) / 10;
};

export const detectParcelDimensionsFromImage = async ({
    imageBase64,
    mimeType = "image/jpeg",
    notes = "",
    strictLiveCheck = false
}) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new Error("GEMINI_API_KEY is missing on the server.");
    }

    if (!imageBase64 || typeof imageBase64 !== "string") {
        throw new Error("Parcel image data is required.");
    }

    let resolvedMime = mimeType;
    let cleanBase64 = imageBase64.trim();

    const dataUriMatch = cleanBase64.match(/^data:([^;]+);base64,(.+)$/i);
    if (dataUriMatch) {
        resolvedMime = dataUriMatch[1] || resolvedMime;
        cleanBase64 = dataUriMatch[2];
    }

    if (!cleanBase64 || cleanBase64.length < 100) {
        throw new Error("Camera frame appears empty.");
    }

    if (cleanBase64.length > 14 * 1024 * 1024) {
        throw new Error("Captured frame is too large.");
    }

    const prompt = [
        "You are a real-time Computer Vision parcel metrology assistant for a last-mile courier scanner.",
        "Step 1 (Environment & Alignment Assessment):",
        strictLiveCheck
            ? "- Decide whether the live camera frame is adequately lit, reasonably sharp, and shows a clear parcel/box/envelope/object with enough framing to estimate dimensions (set environmentReady = true). If it is an empty wall/blank surface, pitch black, severely blurry, or too zoomed in with no identifiable parcel/object, set environmentReady = false and give a short actionable alignmentHint (e.g., 'Center the parcel inside the frame', 'Hold steady & add lighting', 'Move slightly back to fit all edges')."
            : "- Assess framing and lighting cleanly (environmentReady = true if a parcel or foreground object is visible, false otherwise) and provide alignmentHint.",
        "Step 2 (Metrology):",
        "- Compare against any visible reference cues (hands ~18 cm, phone ~15 cm, keyboard, tape ~4.8 cm, A4 label ~21x29.7 cm, floor tiles ~30-60 cm, desk/chair proportions).",
        "- Predict external bounding dimensions in cm: lengthCm >= widthCm, and heightCm.",
        "- Estimate shipping weight (estimatedWeightKg) and classify packageType.",
        `- Also classify the visible item/parcel into objectType using ONLY one exact value from: ${OBJECT_TYPE_OPTIONS.join(", ")}.`,
        notes ? `Context: ${String(notes).slice(0, 200)}` : "",
        "In the reasoning field, describe visual cues cleanly in neutral metrology language without naming model or brand names."
    ]
        .filter(Boolean)
        .join("\n");

    const responseSchema = {
        type: "OBJECT",
        properties: {
            environmentReady: { type: "BOOLEAN" },
            alignmentHint: { type: "STRING" },
            lengthCm: { type: "NUMBER" },
            widthCm: { type: "NUMBER" },
            heightCm: { type: "NUMBER" },
            estimatedWeightKg: { type: "NUMBER" },
            packageType: { type: "STRING" },
            objectType: { type: "STRING" },
            confidence: { type: "STRING" },
            reasoning: { type: "STRING" }
        },
        required: [
            "environmentReady",
            "alignmentHint",
            "lengthCm",
            "widthCm",
            "heightCm",
            "estimatedWeightKg",
            "packageType",
            "objectType",
            "confidence",
            "reasoning"
        ]
    };

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        apiKey
    )}`;

    const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
            contents: [
                {
                    parts: [
                        { text: prompt },
                        {
                            inlineData: {
                                mimeType: resolvedMime || "image/jpeg",
                                data: cleanBase64
                            }
                        }
                    ]
                }
            ],
            generationConfig: {
                temperature: 0.1,
                responseMimeType: "application/json",
                responseSchema
            }
        })
    });

    if (!response.ok) {
        const errBody = await response.text().catch(() => "");
        throw new Error(`Vision API ${response.status}: ${errBody.slice(0, 200)}`);
    }

    const json = await response.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
        throw new Error("Computer Vision model returned an empty response.");
    }

    const parsed = JSON.parse(rawText);

    const dimsHorizontal = [
        clamp(parsed.lengthCm, 25, 2, 300),
        clamp(parsed.widthCm, 20, 2, 300)
    ].sort((a, b) => b - a);

    const lengthCm = dimsHorizontal[0];
    const widthCm = dimsHorizontal[1];
    const heightCm = clamp(parsed.heightCm, 12, 1, 300);
    const estimatedWeightKg = clamp(parsed.estimatedWeightKg, 1.5, 0.1, 200);
    const volumetricWeightKg =
        Math.round(((lengthCm * widthCm * heightCm) / 5000) * 100) / 100;

    const rawConf = String(parsed.confidence || "MEDIUM").toUpperCase();
    const confidence = ["HIGH", "MEDIUM", "LOW"].includes(rawConf) ? rawConf : "MEDIUM";
    const objectType = normalizeObjectType(parsed.objectType || parsed.packageType);

    return {
        environmentReady: typeof parsed.environmentReady === "boolean" ? parsed.environmentReady : true,
        alignmentHint: String(parsed.alignmentHint || "Parcel aligned cleanly").trim(),
        lengthCm,
        widthCm,
        heightCm,
        estimatedWeightKg,
        volumetricWeightKg,
        packageType: String(parsed.packageType || "Parcel Box").trim().slice(0, 60),
        objectType,
        categoryBasePrice: OBJECT_TYPE_BASE_PRICES[objectType] ?? OBJECT_TYPE_BASE_PRICES.Other,
        confidence,
        reasoning: String(parsed.reasoning || "Dimensions estimated via automated vision.").trim(),
        model: "gemini-2.5-flash"
    };
};
