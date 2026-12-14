import {
    getAiPricingPolicy,
    updateAiPricingPolicy,
    resetAiPricingPolicy,
    evaluateShipmentPriceWithAI,
    computeBaseTariffFromPolicy,
    normalizeObjectType,
    OBJECT_TYPE_BASE_PRICES,
    DISTANCE_FARE_RULE
} from "../services/aiPricing.service.js";
import { resolveLocationInput } from "../services/order.service.js";
import { predictDeliveryEta } from "../services/etaPrediction.service.js";

export const getAiPolicy = async (req, res) => {
    try {
        const policy = await getAiPricingPolicy();
        res.json({
            success: true,
            data: {
                ...policy,
                objectTypeBasePrices: OBJECT_TYPE_BASE_PRICES,
                distanceFareRule: DISTANCE_FARE_RULE
            }
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            message: err.message
        });
    }
};

export const saveAiPolicy = async (req, res) => {
    try {
        const policy = await updateAiPricingPolicy(req.body || {});
        res.json({
            success: true,
            message: "Automated Pricing Policy updated successfully.",
            data: policy
        });
    } catch (err) {
        res.status(400).json({
            success: false,
            message: err.message
        });
    }
};

export const resetAiPolicy = async (req, res) => {
    try {
        const policy = await resetAiPricingPolicy();
        res.json({
            success: true,
            message: "Automated Pricing Policy reset to defaults.",
            data: policy
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            message: err.message
        });
    }
};

export const simulateAiPricing = async (req, res) => {
    try {
        const {
            pickupAddress = "",
            dropAddress = "",
            pickupLat,
            pickupLng,
            dropLat,
            dropLng,
            lengthCm = 35,
            widthCm = 25,
            heightCm = 20,
            actualWeight = 5,
            orderType = "B2C",
            objectType = "Other",
            paymentType = "PREPAID"
        } = req.body || {};

        const resolvedObjectType = normalizeObjectType(objectType);

        const [pickupLoc, dropLoc] = await Promise.all([
            resolveLocationInput({ address: pickupAddress, lat: pickupLat, lng: pickupLng }),
            resolveLocationInput({ address: dropAddress, lat: dropLat, lng: dropLng })
        ]);

        const volumetricWeight =
            (Number(lengthCm) * Number(widthCm) * Number(heightCm)) / 5000;
        const billableWeight = Math.max(Number(actualWeight), volumetricWeight);
        const policy = await getAiPricingPolicy();
        const { ratePerKg, baseDeliveryCharge, codCharge } = computeBaseTariffFromPolicy({
            orderType,
            paymentType,
            billableWeight,
            policy
        });

        const [aiResult, etaPrediction] = await Promise.all([
            evaluateShipmentPriceWithAI({
                pickupAddress: pickupAddress.trim(),
                dropAddress: dropAddress.trim(),
                pickupLat: pickupLoc.lat,
                pickupLng: pickupLoc.lng,
                dropLat: dropLoc.lat,
                dropLng: dropLoc.lng,
                lengthCm: Number(lengthCm),
                widthCm: Number(widthCm),
                heightCm: Number(heightCm),
                actualWeight: Number(actualWeight),
                volumetricWeight,
                billableWeight,
                orderType,
                objectType: resolvedObjectType,
                paymentType,
                baseDeliveryCharge,
                codCharge,
                skipCache: true
            }),
            predictDeliveryEta({
                pickupAddress: pickupAddress.trim(),
                dropAddress: dropAddress.trim(),
                pickupPincode: pickupLoc.pincode,
                dropPincode: dropLoc.pincode,
                pickupLat: pickupLoc.lat,
                pickupLng: pickupLoc.lng,
                dropLat: dropLoc.lat,
                dropLng: dropLoc.lng,
                status: "PENDING",
                lengthCm: Number(lengthCm),
                widthCm: Number(widthCm),
                heightCm: Number(heightCm),
                actualWeight: Number(actualWeight),
                volumetricWeight,
                billableWeight,
                orderType,
                objectType: resolvedObjectType,
                paymentType,
                skipCache: true
            }).catch((err) => {
                console.error("Simulate ETA prediction failed:", err.message);
                return null;
            })
        ]);

        res.json({
            success: true,
            data: {
                ...aiResult,
                etaPrediction,
                ratePerKg,
                pickupAddress: pickupAddress.trim(),
                dropAddress: dropAddress.trim(),
                volumetric: volumetricWeight.toFixed(2),
                billable: billableWeight.toFixed(2)
            }
        });
    } catch (err) {
        res.status(400).json({
            success: false,
            message: err.message
        });
    }
};
