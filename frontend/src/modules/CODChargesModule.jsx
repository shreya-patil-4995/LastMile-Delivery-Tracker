import React, { useState, useEffect } from "react";
import { CircleDollarSign, Check, ShieldAlert } from "lucide-react";
import { api } from "../utils/api";

export default function CODChargesModule() {
  const [policy, setPolicy] = useState(null);
  const [codInput, setCodInput] = useState("50");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [savedNotice, setSavedNotice] = useState("");

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      setLoading(true);
      const res = await api.getAiPricingPolicy();
      if (res.success && res.data) {
        setPolicy(res.data);
        setCodInput(String(res.data.defaultCodCharge ?? 50));
      }
    } catch (err) {
      setErrorMessage(err.message || "Failed to load COD policy.");
    } finally {
      setLoading(false);
    }
  }

  const handleSaveCOD = async (e) => {
    e.preventDefault();
    setErrorMessage("");
    setSavedNotice("");
    const parsedVal = Number(codInput);
    if (!Number.isFinite(parsedVal) || parsedVal < 0) {
      setErrorMessage("Please enter a valid non-negative COD fee.");
      return;
    }

    try {
      setSaving(true);
      const res = await api.updateAiPricingPolicy({ defaultCodCharge: parsedVal });
      if (res.success && res.data) {
        setPolicy(res.data);
        setCodInput(String(res.data.defaultCodCharge));
        setSavedNotice("Global COD surcharge saved in Automated Pricing Policy.");
      }
    } catch (err) {
      setErrorMessage(err.message || "Failed to update COD Charge.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fade-in">
      <div className="page-title-section">
        <div>
          <h1 className="page-title">COD Surcharges Configuration</h1>
          <p className="page-subtitle">
            Manage global Cash on Delivery handling fees applied by the Automated Pricing Engine
          </p>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "20px", marginBottom: "28px" }}>
        <div style={{ backgroundColor: "var(--bg-card)", border: "1px solid var(--border)", padding: "20px", borderRadius: "var(--radius-lg)" }}>
          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontWeight: "600" }}>
            Active Global COD Surcharge
          </div>
          <div style={{ fontSize: "1.9rem", fontWeight: "800", color: "var(--primary)", marginTop: "4px" }}>
            ₹{Number(policy?.defaultCodCharge ?? codInput ?? 0).toFixed(2)}
          </div>
          <p style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: "4px" }}>
            Automatically applied to all Cash on Delivery shipments (editable per order)
          </p>
        </div>

        <form
          onSubmit={handleSaveCOD}
          style={{ backgroundColor: "var(--bg-card)", border: "1px solid var(--border)", padding: "20px", borderRadius: "var(--radius-lg)" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: "700", fontSize: "0.9rem", marginBottom: "12px" }}>
            <CircleDollarSign size={18} className="text-primary" /> Update COD Handling Fee (₹)
          </div>
          {loading ? (
            <div style={{ color: "var(--text-muted)", fontSize: "0.8rem" }}>Loading policy...</div>
          ) : (
            <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
              <input
                type="number"
                step="0.5"
                min="0"
                className="form-input"
                style={{ flex: 1, minWidth: "160px" }}
                value={codInput}
                onChange={(e) => setCodInput(e.target.value)}
              />
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <Check size={15} /> {saving ? "Saving..." : "Save COD Fee"}
              </button>
            </div>
          )}
          {errorMessage && (
            <div style={{ color: "var(--status-failed)", fontSize: "0.78rem", marginTop: "8px", display: "flex", alignItems: "center", gap: "4px" }}>
              <ShieldAlert size={14} /> {errorMessage}
            </div>
          )}
          {savedNotice && (
            <div style={{ color: "var(--status-delivered)", fontSize: "0.78rem", marginTop: "8px", fontWeight: "600" }}>
              {savedNotice}
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
