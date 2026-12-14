import {
  getAdminLogisticsInsightsService,
  askLogisticsAgentService,
  saveRecommendationDecisionService,
} from "../services/logisticsAiAgent.service.js";

export const getLogisticsInsights = async (req, res) => {
  try {
    const forceRefresh = req.query?.refresh === "1" || req.query?.refresh === "true";
    const data = await getAdminLogisticsInsightsService({ forceRefresh });
    return res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    console.error("getLogisticsInsights error:", err);
    return res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || "Failed to generate logistics insights.",
    });
  }
};

export const askLogisticsAgent = async (req, res) => {
  try {
    const { question, history } = req.body || {};
    const data = await askLogisticsAgentService({ question, history });
    return res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    console.error("askLogisticsAgent error:", err);
    return res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || "Failed to query logistics advisor.",
    });
  }
};

export const saveRecommendationDecision = async (req, res) => {
  try {
    const key = decodeURIComponent(req.params.key || "");
    const { status, note } = req.body || {};
    const saved = await saveRecommendationDecisionService({
      recommendationKey: key,
      status,
      note,
      adminUser: req.user,
    });
    return res.status(200).json({
      success: true,
      message: `Recommendation marked as ${saved.status}.`,
      data: saved,
    });
  } catch (err) {
    console.error("saveRecommendationDecision error:", err);
    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message || "Failed to save recommendation decision.",
    });
  }
};
