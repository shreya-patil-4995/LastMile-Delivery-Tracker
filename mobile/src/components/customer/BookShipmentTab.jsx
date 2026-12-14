import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Modal,
  Alert,
  ActivityIndicator,
  Image,
  ScrollView,
} from "react-native";
import { PlusCircle, ChevronDown, Check, LocateFixed, Camera, Sparkles } from "lucide-react-native";
import { api } from "../../utils/api";
import {
  getCurrentGpsCoordinates,
  reverseGeocodeCoords,
} from "../../utils/location";
import { fetchMapAddressSuggestions } from "../../utils/addressAndVision";
import LiveCameraDimensionModal from "../LiveCameraDimensionModal";
import AiEtaCard from "../AiEtaCard";
import { OBJECT_TYPE_OPTIONS } from "../../utils/objectTypes";

const PAYMENT_OPTIONS = [
  { value: "PREPAID", label: "Prepaid (Cards/UPI)" },
  { value: "COD", label: "Cash on Delivery (COD)" },
];

const ORDER_TYPE_OPTIONS = [
  { value: "B2C", label: "B2C Retail Delivery" },
  { value: "B2B", label: "B2B Corporate Dispatch" },
];

export default function BookShipmentTab({
  theme,
  user,
  geoapifyKey,
  onOrderCreated,
}) {
  const [bookingForm, setBookingForm] = useState({
    senderName: `${user?.firstName || ""} ${user?.lastName || ""}`.trim(),
    senderPhone: user?.phone || "",
    senderEmail: user?.email || "",
    pickupAddress: "",
    receiverName: "",
    receiverPhone: "",
    receiverEmail: "",
    dropAddress: "",
    actualWeight: "1.0",
    lengthCm: "10",
    widthCm: "10",
    heightCm: "10",
    paymentType: "PREPAID",
    orderType: "B2C",
    objectType: "Other",
  });

  const [pickupCoords, setPickupCoords] = useState(null);
  const [dropCoords, setDropCoords] = useState(null);
  const [pricingEstimate, setPricingEstimate] = useState(null);
  const [estimating, setEstimating] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [pickupSuggestions, setPickupSuggestions] = useState([]);
  const [dropSuggestions, setDropSuggestions] = useState([]);
  const [showPickupSuggestions, setShowPickupSuggestions] = useState(false);
  const [showDropSuggestions, setShowDropSuggestions] = useState(false);

  const [pickerModal, setPickerModal] = useState(null); // "payment" | "orderType" | null
  const [locatingType, setLocatingType] = useState(null); // "pickup" | "drop" | null
  const [parcelImageUri, setParcelImageUri] = useState(null);
  const [cameraScannerOpen, setCameraScannerOpen] = useState(false);
  const [visionResult, setVisionResult] = useState(null);

  const pickupDebounce = useRef(null);
  const dropDebounce = useRef(null);

  const effectiveKey =
    geoapifyKey ||
    process.env.EXPO_PUBLIC_GEOAPIFY_API_KEY ||
    "";

  const fetchSuggestions = async (text, type) => {
    if (!text || text.length < 3) {
      if (type === "pickup") setPickupSuggestions([]);
      else setDropSuggestions([]);
      return;
    }

    const list = await fetchMapAddressSuggestions(text, effectiveKey);
    if (type === "pickup") {
      setPickupSuggestions(list);
      setShowPickupSuggestions(list.length > 0);
    } else {
      setDropSuggestions(list);
      setShowDropSuggestions(list.length > 0);
    }
  };

  const handleCameraDimensionsDetected = (data) => {
    setCameraScannerOpen(false);
    setParcelImageUri(data.snapshotUri || null);
    setVisionResult(data);
    setBookingForm((prev) => ({
      ...prev,
      lengthCm: String(data.lengthCm),
      widthCm: String(data.widthCm),
      heightCm: String(data.heightCm),
      actualWeight: String(data.estimatedWeightKg ?? prev.actualWeight),
      objectType: data.objectType || prev.objectType,
    }));
  };

  const handleAddressChange = (text, type) => {
    if (type === "pickup") {
      setBookingForm((prev) => ({ ...prev, pickupAddress: text }));
      setPickupCoords(null);
      if (pickupDebounce.current) clearTimeout(pickupDebounce.current);
      pickupDebounce.current = setTimeout(() => fetchSuggestions(text, "pickup"), 250);
    } else {
      setBookingForm((prev) => ({ ...prev, dropAddress: text }));
      setDropCoords(null);
      if (dropDebounce.current) clearTimeout(dropDebounce.current);
      dropDebounce.current = setTimeout(() => fetchSuggestions(text, "drop"), 250);
    }
  };

  const handleSelectSuggestion = (suggestion, type) => {
    if (type === "pickup") {
      setBookingForm((prev) => ({ ...prev, pickupAddress: suggestion.formatted }));
      setPickupCoords({
        lat: suggestion.lat,
        lng: suggestion.lon,
        name: suggestion.formatted,
      });
      setPickupSuggestions([]);
      setShowPickupSuggestions(false);
    } else {
      setBookingForm((prev) => ({ ...prev, dropAddress: suggestion.formatted }));
      setDropCoords({
        lat: suggestion.lat,
        lng: suggestion.lon,
        name: suggestion.formatted,
      });
      setDropSuggestions([]);
      setShowDropSuggestions(false);
    }
  };

  const handleUseCurrentGps = async (type) => {
    try {
      setLocatingType(type);
      const coords = await getCurrentGpsCoordinates();
      const address = await reverseGeocodeCoords(
        coords.latitude,
        coords.longitude,
        effectiveKey
      );

      if (type === "pickup") {
        setBookingForm((prev) => ({ ...prev, pickupAddress: address }));
        setPickupCoords({
          lat: coords.latitude,
          lng: coords.longitude,
          name: address,
          fromGps: true,
        });
        setPickupSuggestions([]);
        setShowPickupSuggestions(false);
      } else {
        setBookingForm((prev) => ({ ...prev, dropAddress: address }));
        setDropCoords({
          lat: coords.latitude,
          lng: coords.longitude,
          name: address,
          fromGps: true,
        });
        setDropSuggestions([]);
        setShowDropSuggestions(false);
      }
    } catch (err) {
      Alert.alert(
        "GPS Location Unavailable",
        err.message || "Could not retrieve your current GPS location."
      );
    } finally {
      setLocatingType(null);
    }
  };

  const recalculatePricingEstimates = async () => {
    if (!bookingForm.pickupAddress.trim() || !bookingForm.dropAddress.trim()) {
      Alert.alert("Missing Addresses", "Please enter both Pickup and Drop Addresses first.");
      return;
    }

    try {
      setEstimating(true);
      setPricingEstimate(null);
      const res = await api.estimateOrderCharges({
        pickupAddress: bookingForm.pickupAddress.trim(),
        dropAddress: bookingForm.dropAddress.trim(),
        pickupLat: pickupCoords?.lat,
        pickupLng: pickupCoords?.lng,
        dropLat: dropCoords?.lat,
        dropLng: dropCoords?.lng,
        actualWeight: Number(bookingForm.actualWeight) || 1,
        lengthCm: Number(bookingForm.lengthCm) || 10,
        widthCm: Number(bookingForm.widthCm) || 10,
        heightCm: Number(bookingForm.heightCm) || 10,
        paymentType: bookingForm.paymentType,
        orderType: bookingForm.orderType,
        objectType: bookingForm.objectType,
      });

      if (res.success) {
        setPricingEstimate(res.data);
      } else {
        setPricingEstimate({ error: res.message || "Failed to estimate pricing." });
      }
    } catch (err) {
      setPricingEstimate({
        error: err.message || "Failed to estimate shipment pricing.",
      });
    } finally {
      setEstimating(false);
    }
  };

  // Auto-recalculate when weight/dimensions/modes change after an initial estimate
  useEffect(() => {
    if (pricingEstimate && !pricingEstimate.error) {
      api
        .estimateOrderCharges({
          pickupAddress: bookingForm.pickupAddress.trim(),
          dropAddress: bookingForm.dropAddress.trim(),
          pickupLat: pickupCoords?.lat,
          pickupLng: pickupCoords?.lng,
          dropLat: dropCoords?.lat,
          dropLng: dropCoords?.lng,
          actualWeight: Number(bookingForm.actualWeight) || 1,
          lengthCm: Number(bookingForm.lengthCm) || 10,
          widthCm: Number(bookingForm.widthCm) || 10,
          heightCm: Number(bookingForm.heightCm) || 10,
          paymentType: bookingForm.paymentType,
          orderType: bookingForm.orderType,
          objectType: bookingForm.objectType,
        })
        .then((res) => {
          if (res.success) setPricingEstimate(res.data);
        })
        .catch((err) => {
          setPricingEstimate({ error: err.message });
        });
    }
  }, [
    bookingForm.actualWeight,
    bookingForm.lengthCm,
    bookingForm.widthCm,
    bookingForm.heightCm,
    bookingForm.paymentType,
    bookingForm.orderType,
    bookingForm.objectType,
  ]);

  const handleConfirmBooking = async () => {
    const senderName = bookingForm.senderName.trim();
    const senderPhone = bookingForm.senderPhone.trim();
    const senderEmail = bookingForm.senderEmail.trim();
    const receiverName = bookingForm.receiverName.trim();
    const receiverPhone = bookingForm.receiverPhone.trim();
    const receiverEmail = bookingForm.receiverEmail.trim();
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (senderName.length < 2 || senderPhone.replace(/\D/g, "").length < 7 || !emailRe.test(senderEmail)) {
      Alert.alert(
        "Invalid Sender Details",
        "Please enter valid Sender Name, Contact Number (7+ digits), and Email."
      );
      return;
    }
    if (receiverName.length < 2 || receiverPhone.replace(/\D/g, "").length < 7 || !emailRe.test(receiverEmail)) {
      Alert.alert(
        "Invalid Receiver Details",
        "Please enter valid Receiver Name, Contact Number (7+ digits), and Email."
      );
      return;
    }
    if (!bookingForm.pickupAddress.trim() || !bookingForm.dropAddress.trim()) {
      Alert.alert(
        "Missing Addresses",
        "Please fill in both Sender pickup address and Receiver delivery address."
      );
      return;
    }
    if (pricingEstimate?.error) {
      Alert.alert("Cannot Create Order", pricingEstimate.error);
      return;
    }

    let currentEstimate = pricingEstimate;
    if (!currentEstimate) {
      try {
        setSubmitting(true);
        const res = await api.estimateOrderCharges({
          pickupAddress: bookingForm.pickupAddress.trim(),
          dropAddress: bookingForm.dropAddress.trim(),
          pickupLat: pickupCoords?.lat,
          pickupLng: pickupCoords?.lng,
          dropLat: dropCoords?.lat,
          dropLng: dropCoords?.lng,
          actualWeight: Number(bookingForm.actualWeight) || 1,
          lengthCm: Number(bookingForm.lengthCm) || 10,
          widthCm: Number(bookingForm.widthCm) || 10,
          heightCm: Number(bookingForm.heightCm) || 10,
          paymentType: bookingForm.paymentType,
          orderType: bookingForm.orderType,
          objectType: bookingForm.objectType,
        });
        if (res.success) {
          currentEstimate = res.data;
          setPricingEstimate(res.data);
        } else {
          Alert.alert("Error", res.message || "Failed to calculate shipment costs.");
          setSubmitting(false);
          return;
        }
      } catch (err) {
        Alert.alert(
          "Pricing Error",
          err.message || "Failed to calculate shipment costs."
        );
        setSubmitting(false);
        return;
      }
    }

    try {
      setSubmitting(true);
      const res = await api.createOrder({
        customerId: user.id,
        senderName,
        senderPhone,
        senderEmail,
        senderAddress: bookingForm.pickupAddress.trim(),
        receiverName,
        receiverPhone,
        receiverEmail,
        receiverAddress: bookingForm.dropAddress.trim(),
        pickupAddress: bookingForm.pickupAddress.trim(),
        dropAddress: bookingForm.dropAddress.trim(),
        pickupLat: pickupCoords?.lat,
        pickupLng: pickupCoords?.lng,
        dropLat: dropCoords?.lat,
        dropLng: dropCoords?.lng,
        actualWeight: Number(bookingForm.actualWeight) || 1,
        lengthCm: Number(bookingForm.lengthCm) || 10,
        widthCm: Number(bookingForm.widthCm) || 10,
        heightCm: Number(bookingForm.heightCm) || 10,
        paymentType: bookingForm.paymentType,
        orderType: bookingForm.orderType,
        objectType: bookingForm.objectType,
        totalAmount: Number(currentEstimate?.totalAmount || 0),
      });

      if (res.success) {
        setBookingForm({
          senderName: `${user?.firstName || ""} ${user?.lastName || ""}`.trim(),
          senderPhone: user?.phone || "",
          senderEmail: user?.email || "",
          pickupAddress: "",
          receiverName: "",
          receiverPhone: "",
          receiverEmail: "",
          dropAddress: "",
          actualWeight: "1.0",
          lengthCm: "10",
          widthCm: "10",
          heightCm: "10",
          paymentType: "PREPAID",
          orderType: "B2C",
          objectType: "Other",
        });
        setPickupCoords(null);
        setDropCoords(null);
        setPricingEstimate(null);
        setParcelImageUri(null);
        setVisionResult(null);
        onOrderCreated(res.data.id);
      }
    } catch (err) {
      Alert.alert("Booking Failed", err.message || "Failed to book shipment.");
    } finally {
      setSubmitting(false);
    }
  };

  const selectedPaymentLabel =
    PAYMENT_OPTIONS.find((p) => p.value === bookingForm.paymentType)?.label ||
    bookingForm.paymentType;
  const selectedOrderTypeLabel =
    ORDER_TYPE_OPTIONS.find((t) => t.value === bookingForm.orderType)?.label ||
    bookingForm.orderType;
  const selectedObjectTypeLabel =
    OBJECT_TYPE_OPTIONS.find((o) => o.value === bookingForm.objectType)?.label ||
    bookingForm.objectType;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.bgCard, borderColor: theme.border },
      ]}
    >
      <View style={styles.cardHeader}>
        <PlusCircle size={18} color={theme.primary} />
        <Text style={[styles.cardTitle, { color: theme.primary }]}>
          Book Courier Shipment
        </Text>
      </View>

      <View style={styles.form}>
        {/* SENDER DETAILS (PICKUP PARTY) */}
        <View
          style={{
            padding: 12,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.bgApp,
            gap: 10,
            zIndex: 20,
          }}
        >
          <View style={styles.labelRow}>
            <Text style={{ fontSize: 11, fontWeight: "800", color: theme.primary }}>
              SENDER DETAILS (PICKUP PARTY)
            </Text>
            <TouchableOpacity
              style={[
                styles.gpsBtn,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
              onPress={() =>
                setBookingForm((prev) => ({
                  ...prev,
                  senderName: `${user?.firstName || ""} ${user?.lastName || ""}`.trim(),
                  senderPhone: user?.phone || "",
                  senderEmail: user?.email || "",
                }))
              }
            >
              <Text style={[styles.gpsBtnText, { color: theme.primary }]}>
                Use My Profile
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.formGroup}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Sender Full Name *
            </Text>
            <TextInput
              style={[
                styles.input,
                { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary },
              ]}
              placeholder="e.g. Aarav Patel"
              placeholderTextColor={theme.textMuted}
              value={bookingForm.senderName}
              onChangeText={(val) => setBookingForm((prev) => ({ ...prev, senderName: val }))}
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Sender Contact Number *
            </Text>
            <TextInput
              style={[
                styles.input,
                { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary },
              ]}
              placeholder="e.g. 9876543210"
              placeholderTextColor={theme.textMuted}
              keyboardType="phone-pad"
              value={bookingForm.senderPhone}
              onChangeText={(val) => setBookingForm((prev) => ({ ...prev, senderPhone: val }))}
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Sender Email *
            </Text>
            <TextInput
              style={[
                styles.input,
                { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary },
              ]}
              placeholder="sender@gmail.com"
              placeholderTextColor={theme.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              value={bookingForm.senderEmail}
              onChangeText={(val) => setBookingForm((prev) => ({ ...prev, senderEmail: val }))}
            />
          </View>

          {/* Pickup Full Address */}
          <View style={[styles.formGroup, { zIndex: 20 }]}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: theme.textSecondary, marginBottom: 0 }]}>
                Sender Complete Pickup Address *
              </Text>
              <TouchableOpacity
                style={[
                  styles.gpsBtn,
                  { backgroundColor: theme.bgCard, borderColor: theme.border },
                ]}
                onPress={() => handleUseCurrentGps("pickup")}
                disabled={locatingType === "pickup"}
              >
                {locatingType === "pickup" ? (
                  <ActivityIndicator size="small" color={theme.primary} />
                ) : (
                  <>
                    <LocateFixed size={12} color={theme.primary} />
                    <Text style={[styles.gpsBtnText, { color: theme.primary }]}>
                      Use GPS
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: theme.bgCard,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
              placeholder="Enter city and detailed pickup street address..."
              placeholderTextColor={theme.textMuted}
              value={bookingForm.pickupAddress}
              onChangeText={(val) => handleAddressChange(val, "pickup")}
              onFocus={() => {
                if (pickupSuggestions.length > 0) setShowPickupSuggestions(true);
              }}
            />
            {pickupCoords?.lat ? (
              <Text style={{ fontSize: 10, color: theme.success, fontWeight: "700", marginTop: 4 }}>
                ✓ Verified on Map ({pickupCoords.lat.toFixed(4)}, {pickupCoords.lng.toFixed(4)})
              </Text>
            ) : (
              <Text style={{ fontSize: 10, color: theme.status.PENDING.dot, fontWeight: "600", marginTop: 4 }}>
                Type street/area and select from map suggestions or Use GPS
              </Text>
            )}
            {showPickupSuggestions && pickupSuggestions.length > 0 && (
              <View
                style={[
                  styles.suggestionsBox,
                  {
                    backgroundColor: theme.bgCard,
                    borderColor: theme.border,
                  },
                ]}
              >
                {pickupSuggestions.map((s, idx) => (
                  <TouchableOpacity
                    key={idx}
                    style={[
                      styles.suggestionItem,
                      idx < pickupSuggestions.length - 1 && {
                        borderBottomWidth: 1,
                        borderBottomColor: theme.border,
                      },
                    ]}
                    onPress={() => handleSelectSuggestion(s, "pickup")}
                  >
                    <Text style={[styles.suggestionText, { color: theme.textPrimary }]}>
                      {s.formatted}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        </View>

        {/* RECEIVER DETAILS (DELIVERY PARTY) */}
        <View
          style={{
            padding: 12,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.bgApp,
            gap: 10,
            zIndex: 10,
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "800", color: theme.primary }}>
            RECEIVER DETAILS (DELIVERY PARTY)
          </Text>

          <View style={styles.formGroup}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Receiver Full Name *
            </Text>
            <TextInput
              style={[
                styles.input,
                { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary },
              ]}
              placeholder="e.g. Priya Sharma"
              placeholderTextColor={theme.textMuted}
              value={bookingForm.receiverName}
              onChangeText={(val) => setBookingForm((prev) => ({ ...prev, receiverName: val }))}
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Receiver Contact Number *
            </Text>
            <TextInput
              style={[
                styles.input,
                { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary },
              ]}
              placeholder="e.g. 9811002202"
              placeholderTextColor={theme.textMuted}
              keyboardType="phone-pad"
              value={bookingForm.receiverPhone}
              onChangeText={(val) => setBookingForm((prev) => ({ ...prev, receiverPhone: val }))}
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Receiver Email (Notifications & Tracking) *
            </Text>
            <TextInput
              style={[
                styles.input,
                { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary },
              ]}
              placeholder="receiver@gmail.com"
              placeholderTextColor={theme.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              value={bookingForm.receiverEmail}
              onChangeText={(val) => setBookingForm((prev) => ({ ...prev, receiverEmail: val }))}
            />
          </View>

          {/* Drop Full Address */}
          <View style={[styles.formGroup, { zIndex: 10 }]}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: theme.textSecondary, marginBottom: 0 }]}>
                Receiver Complete Delivery Address *
              </Text>
              <TouchableOpacity
                style={[
                  styles.gpsBtn,
                  { backgroundColor: theme.bgCard, borderColor: theme.border },
                ]}
                onPress={() => handleUseCurrentGps("drop")}
                disabled={locatingType === "drop"}
              >
                {locatingType === "drop" ? (
                  <ActivityIndicator size="small" color={theme.primary} />
                ) : (
                  <>
                    <LocateFixed size={12} color={theme.primary} />
                    <Text style={[styles.gpsBtnText, { color: theme.primary }]}>
                      Use GPS
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: theme.bgCard,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
              placeholder="Enter city and detailed destination drop address..."
              placeholderTextColor={theme.textMuted}
              value={bookingForm.dropAddress}
              onChangeText={(val) => handleAddressChange(val, "drop")}
              onFocus={() => {
                if (dropSuggestions.length > 0) setShowDropSuggestions(true);
              }}
            />
            {dropCoords?.lat ? (
              <Text style={{ fontSize: 10, color: theme.success, fontWeight: "700", marginTop: 4 }}>
                ✓ Verified on Map ({dropCoords.lat.toFixed(4)}, {dropCoords.lng.toFixed(4)})
              </Text>
            ) : (
              <Text style={{ fontSize: 10, color: theme.status.PENDING.dot, fontWeight: "600", marginTop: 4 }}>
                Type street/area and select from map suggestions or Use GPS
              </Text>
            )}
            {showDropSuggestions && dropSuggestions.length > 0 && (
              <View
                style={[
                  styles.suggestionsBox,
                  {
                    backgroundColor: theme.bgCard,
                    borderColor: theme.border,
                  },
                ]}
              >
                {dropSuggestions.map((s, idx) => (
                  <TouchableOpacity
                    key={idx}
                    style={[
                      styles.suggestionItem,
                      idx < dropSuggestions.length - 1 && {
                        borderBottomWidth: 1,
                        borderBottomColor: theme.border,
                      },
                    ]}
                    onPress={() => handleSelectSuggestion(s, "drop")}
                  >
                    <Text style={[styles.suggestionText, { color: theme.textPrimary }]}>
                      {s.formatted}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        </View>

        {/* Optional Real-Time Camera Dimension Scanner */}
        <View
          style={{
            padding: 10,
            borderRadius: 6,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: theme.border,
            backgroundColor: theme.bgApp,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Camera size={14} color={theme.primary} />
              <Text style={{ fontSize: 12, fontWeight: "700", color: theme.textPrimary }}>
                Live Camera Scanner (Optional)
              </Text>
            </View>
            <View style={{ flexDirection: "row", gap: 6 }}>
              <TouchableOpacity
                style={[styles.gpsBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
                onPress={() => setCameraScannerOpen(true)}
              >
                <Camera size={12} color={theme.primary} />
                <Text style={[styles.gpsBtnText, { color: theme.primary }]}>
                  {visionResult ? "Re-Scan" : "Scan via Camera"}
                </Text>
              </TouchableOpacity>
              {parcelImageUri && (
                <TouchableOpacity
                  style={[styles.gpsBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
                  onPress={() => {
                    setParcelImageUri(null);
                    setVisionResult(null);
                  }}
                >
                  <Text style={[styles.gpsBtnText, { color: theme.textSecondary }]}>Clear</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {(parcelImageUri || visionResult) && (
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              {parcelImageUri && (
                <Image
                  source={{ uri: parcelImageUri }}
                  style={{ width: 46, height: 46, borderRadius: 4, borderWidth: 1, borderColor: theme.border }}
                />
              )}
              {visionResult && (
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Sparkles size={11} color={theme.primary} />
                    <Text style={{ fontSize: 11, fontWeight: "800", color: theme.primary }}>
                      {visionResult.packageType} • {visionResult.lengthCm}×{visionResult.widthCm}×{visionResult.heightCm} cm ({visionResult.confidence})
                    </Text>
                  </View>
                  <Text style={{ fontSize: 10, color: theme.textMuted }}>{visionResult.reasoning}</Text>
                </View>
              )}
            </View>
          )}
        </View>

        <LiveCameraDimensionModal
          visible={cameraScannerOpen}
          theme={theme}
          onClose={() => setCameraScannerOpen(false)}
          onDetected={handleCameraDimensionsDetected}
        />

        {/* Weight & Dimensions 4-col grid */}
        <View style={styles.row4}>
          <View style={styles.col4}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Weight (Kg)*
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: theme.bgCard,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
              keyboardType="decimal-pad"
              value={bookingForm.actualWeight}
              onChangeText={(v) => setBookingForm({ ...bookingForm, actualWeight: v })}
            />
          </View>
          <View style={styles.col4}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>L (cm)</Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: theme.bgCard,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
              keyboardType="numeric"
              value={bookingForm.lengthCm}
              onChangeText={(v) => setBookingForm({ ...bookingForm, lengthCm: v })}
            />
          </View>
          <View style={styles.col4}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>W (cm)</Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: theme.bgCard,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
              keyboardType="numeric"
              value={bookingForm.widthCm}
              onChangeText={(v) => setBookingForm({ ...bookingForm, widthCm: v })}
            />
          </View>
          <View style={styles.col4}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>H (cm)</Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: theme.bgCard,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
              keyboardType="numeric"
              value={bookingForm.heightCm}
              onChangeText={(v) => setBookingForm({ ...bookingForm, heightCm: v })}
            />
          </View>
        </View>

        {/* Payment Mode & Consignment Type 2-col */}
        <View style={styles.row2}>
          <View style={styles.col2}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Payment Mode
            </Text>
            <TouchableOpacity
              style={[
                styles.selectBtn,
                {
                  backgroundColor: theme.bgCard,
                  borderColor: theme.border,
                },
              ]}
              onPress={() => setPickerModal("payment")}
            >
              <Text
                style={[styles.selectText, { color: theme.textPrimary }]}
                numberOfLines={1}
              >
                {selectedPaymentLabel}
              </Text>
              <ChevronDown size={15} color={theme.textMuted} />
            </TouchableOpacity>
          </View>

          <View style={styles.col2}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Consignment Type
            </Text>
            <TouchableOpacity
              style={[
                styles.selectBtn,
                {
                  backgroundColor: theme.bgCard,
                  borderColor: theme.border,
                },
              ]}
              onPress={() => setPickerModal("orderType")}
            >
              <Text
                style={[styles.selectText, { color: theme.textPrimary }]}
                numberOfLines={1}
              >
                {selectedOrderTypeLabel}
              </Text>
              <ChevronDown size={15} color={theme.textMuted} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.label, { color: theme.textSecondary }]}>
            Object Type (Category Base Price)
          </Text>
          <TouchableOpacity
            style={[
              styles.selectBtn,
              {
                backgroundColor: theme.bgCard,
                borderColor: theme.border,
              },
            ]}
            onPress={() => setPickerModal("objectType")}
          >
            <Text
              style={[styles.selectText, { color: theme.textPrimary }]}
              numberOfLines={1}
            >
              {selectedObjectTypeLabel}
            </Text>
            <ChevronDown size={15} color={theme.textMuted} />
          </TouchableOpacity>
        </View>

        {/* Estimation Box */}
        {pricingEstimate && (
          <View
            style={[
              styles.estimateBox,
              {
                backgroundColor: theme.bgApp,
                borderColor: theme.border,
              },
            ]}
          >
            {pricingEstimate.error ? (
              <Text style={{ color: theme.status.FAILED.dot, fontWeight: "600", fontSize: 12 }}>
                {pricingEstimate.error}
              </Text>
            ) : (
              <View style={{ gap: 6 }}>
                <View style={styles.estRow}>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                    Billing Weight:
                  </Text>
                  <Text style={{ color: theme.textPrimary, fontWeight: "700", fontSize: 12 }}>
                    {pricingEstimate.billable} Kg (Volumetric: {pricingEstimate.volumetric} Kg)
                  </Text>
                </View>
                <View style={styles.estRow}>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                    Category Base ({pricingEstimate.objectType || bookingForm.objectType}):
                  </Text>
                  <Text style={{ color: theme.textPrimary, fontWeight: "700", fontSize: 12 }}>
                    ₹{pricingEstimate.categoryBasePrice ?? pricingEstimate.aiPricing?.categoryBasePrice ?? 0}
                  </Text>
                </View>
                <View style={styles.estRow}>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                    Existing Predicted Cost:
                  </Text>
                  <Text style={{ color: theme.textPrimary, fontWeight: "700", fontSize: 12 }}>
                    ₹{pricingEstimate.predictedCost ?? pricingEstimate.aiPricing?.predictedCost ?? pricingEstimate.baseDeliveryCharge}
                  </Text>
                </View>
                <View style={styles.estRow}>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                    Distance Charge ({pricingEstimate.aiPricing?.telemetry?.distanceKm ?? "—"} km):
                  </Text>
                  <Text style={{ color: theme.textPrimary, fontWeight: "700", fontSize: 12 }}>
                    ₹{pricingEstimate.distanceCharge ?? pricingEstimate.aiPricing?.distanceCharge ?? 30}
                  </Text>
                </View>
                <View style={styles.estRow}>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                    Delivery Charge (Total):
                  </Text>
                  <Text style={{ color: theme.textPrimary, fontWeight: "700", fontSize: 12 }}>
                    ₹{pricingEstimate.deliveryCharge}
                  </Text>
                </View>
                {pricingEstimate.aiPricing?.aiUsed && (
                  <View
                    style={{
                      padding: 8,
                      borderRadius: 6,
                      backgroundColor: theme.bgCard,
                      borderWidth: 1,
                      borderColor: theme.border,
                      gap: 4,
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: "800", color: theme.primary }}>
                      Automated Pricing ({pricingEstimate.aiPricing.telemetry?.distanceKm} km •{" "}
                      {pricingEstimate.aiPricing.telemetry?.trafficLevel} Traffic •{" "}
                      {pricingEstimate.aiPricing.telemetry?.sizeCategory})
                    </Text>
                    {pricingEstimate.aiPricing.factorBreakdown && (
                      <Text style={{ fontSize: 10, color: theme.textMuted }}>
                        Base ₹{pricingEstimate.aiPricing.factorBreakdown.baseZoneCharge} | Dist ₹
                        {pricingEstimate.aiPricing.factorBreakdown.distanceAdjustment} | Traffic ₹
                        {pricingEstimate.aiPricing.factorBreakdown.trafficSurcharge} | Size ₹
                        {pricingEstimate.aiPricing.factorBreakdown.sizeWeightHandling} | Demand ₹
                        {pricingEstimate.aiPricing.factorBreakdown.demandSurge} | Fuel ₹
                        {pricingEstimate.aiPricing.factorBreakdown.fuelOpsSurcharge}
                      </Text>
                    )}
                    {!!pricingEstimate.aiPricing.reasoningSummary && (
                      <Text style={{ fontSize: 10, color: theme.textMuted, fontStyle: "italic" }}>
                        {pricingEstimate.aiPricing.reasoningSummary}
                      </Text>
                    )}
                  </View>
                )}
                <View style={styles.estRow}>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                    COD Surcharge:
                  </Text>
                  <Text style={{ color: theme.textPrimary, fontWeight: "700", fontSize: 12 }}>
                    ₹{pricingEstimate.codCharge}
                  </Text>
                </View>
                <View
                  style={[
                    styles.estRow,
                    styles.estTotalRow,
                    { borderTopColor: theme.border },
                  ]}
                >
                  <Text style={{ color: theme.textPrimary, fontWeight: "800", fontSize: 13 }}>
                    Total Cost Estimate:
                  </Text>
                  <Text style={{ color: theme.primary, fontWeight: "900", fontSize: 14 }}>
                    ₹{pricingEstimate.totalAmount}
                  </Text>
                </View>

                {pricingEstimate.etaPrediction && (
                  <AiEtaCard
                    theme={theme}
                    eta={pricingEstimate.etaPrediction}
                    compact
                    title="Predicted Delivery ETA"
                  />
                )}
              </View>
            )}
          </View>
        )}

        {/* Action Buttons */}
        <View style={styles.btnRow}>
          <TouchableOpacity
            style={[
              styles.btn,
              {
                backgroundColor: theme.bgApp,
                borderColor: theme.border,
                borderWidth: 1,
                opacity:
                  estimating || !bookingForm.pickupAddress || !bookingForm.dropAddress
                    ? 0.6
                    : 1,
              },
            ]}
            onPress={recalculatePricingEstimates}
            disabled={
              estimating || !bookingForm.pickupAddress || !bookingForm.dropAddress
            }
            activeOpacity={0.8}
          >
            {estimating ? (
              <ActivityIndicator size="small" color={theme.textSecondary} />
            ) : (
              <Text style={[styles.btnText, { color: theme.textSecondary }]}>
                Calculate Delivery Cost
              </Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.btn,
              {
                backgroundColor: theme.primary,
                opacity:
                  submitting ||
                  !bookingForm.pickupAddress ||
                  !bookingForm.dropAddress ||
                  !!pricingEstimate?.error
                    ? 0.6
                    : 1,
              },
            ]}
            onPress={handleConfirmBooking}
            disabled={
              submitting ||
              !bookingForm.pickupAddress ||
              !bookingForm.dropAddress ||
              !!pricingEstimate?.error
            }
            activeOpacity={0.85}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={theme.textActiveItem} />
            ) : (
              <Text style={[styles.btnText, { color: theme.textActiveItem }]}>
                Confirm Booking
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Dropdown Picker Modal */}
      <Modal
        visible={!!pickerModal}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerModal(null)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setPickerModal(null)}
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              {pickerModal === "payment"
                ? "Select Payment Mode"
                : pickerModal === "objectType"
                ? "Select Object Type"
                : "Select Consignment Type"}
            </Text>
            <ScrollView style={{ maxHeight: 360 }}>
              {(pickerModal === "payment"
                ? PAYMENT_OPTIONS
                : pickerModal === "objectType"
                ? OBJECT_TYPE_OPTIONS
                : ORDER_TYPE_OPTIONS
              ).map((opt) => {
                const isSelected =
                  pickerModal === "payment"
                    ? bookingForm.paymentType === opt.value
                    : pickerModal === "objectType"
                    ? bookingForm.objectType === opt.value
                    : bookingForm.orderType === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={[
                      styles.modalOption,
                      { borderBottomColor: theme.border },
                      isSelected && { backgroundColor: theme.primaryLight },
                    ]}
                    onPress={() => {
                      if (pickerModal === "payment") {
                        setBookingForm((prev) => ({ ...prev, paymentType: opt.value }));
                      } else if (pickerModal === "objectType") {
                        setBookingForm((prev) => ({ ...prev, objectType: opt.value }));
                      } else {
                        setBookingForm((prev) => ({ ...prev, orderType: opt.value }));
                      }
                      setPickerModal(null);
                    }}
                  >
                    <Text
                      style={{
                        color: theme.textPrimary,
                        fontWeight: isSelected ? "700" : "500",
                        fontSize: 14,
                      }}
                    >
                      {opt.label}
                    </Text>
                    {isSelected && <Check size={16} color={theme.primary} />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 20,
    borderRadius: 6,
    borderWidth: 1,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 18,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "800",
  },
  form: {
    gap: 14,
  },
  formGroup: {
    position: "relative",
  },
  label: {
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 6,
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  gpsBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    borderWidth: 1,
  },
  gpsBtnText: {
    fontSize: 10,
    fontWeight: "700",
  },
  input: {
    width: "100%",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 4,
    borderWidth: 1,
    fontSize: 13,
  },
  suggestionsBox: {
    marginTop: 4,
    borderWidth: 1,
    borderRadius: 4,
    maxHeight: 200,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  suggestionItem: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  suggestionText: {
    fontSize: 12,
  },
  row4: {
    flexDirection: "row",
    gap: 8,
  },
  col4: {
    flex: 1,
  },
  row2: {
    flexDirection: "row",
    gap: 10,
  },
  col2: {
    flex: 1,
  },
  selectBtn: {
    height: 40,
    paddingHorizontal: 10,
    borderRadius: 4,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  selectText: {
    fontSize: 12,
    flex: 1,
  },
  estimateBox: {
    padding: 14,
    borderRadius: 4,
    borderWidth: 1,
  },
  estRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  estTotalRow: {
    borderTopWidth: 1,
    paddingTop: 8,
    marginTop: 4,
  },
  btnRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 6,
  },
  btn: {
    flex: 1,
    height: 42,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  btnText: {
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 8,
    borderWidth: 1,
    overflow: "hidden",
  },
  modalTitle: {
    fontSize: 14,
    fontWeight: "800",
    padding: 16,
  },
  modalOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
});
