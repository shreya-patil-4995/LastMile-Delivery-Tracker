import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { AppState, Platform } from "react-native";

const STORAGE_API_URL_KEY = "custom_api_base_url";

let toastListener = null;
let unauthorizedListener = null;
let cachedCustomBaseUrl = null;

export const registerToastListener = (fn) => {
  toastListener = fn;
  return () => {
    toastListener = null;
  };
};

export const registerUnauthorizedListener = (fn) => {
  unauthorizedListener = fn;
  return () => {
    unauthorizedListener = null;
  };
};

export const showToast = (message, type = "success") => {
  if (toastListener) {
    toastListener({ message, type, id: Date.now() });
  }
};

export const setCustomApiBaseUrl = async (url) => {
  const cleaned = (url || "").trim().replace(/\/+$/, "");
  if (!cleaned) {
    cachedCustomBaseUrl = null;
    await AsyncStorage.removeItem(STORAGE_API_URL_KEY);
    return getApiBaseUrl();
  }
  const normalized = cleaned.endsWith("/api") ? cleaned : `${cleaned}/api`;
  cachedCustomBaseUrl = normalized;
  await AsyncStorage.setItem(STORAGE_API_URL_KEY, normalized);
  return normalized;
};

export const loadCustomApiBaseUrl = async () => {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_API_URL_KEY);
    cachedCustomBaseUrl = saved || null;
  } catch {
    cachedCustomBaseUrl = null;
  }
  return getApiBaseUrl();
};

export const getApiBaseUrl = () => {
  if (cachedCustomBaseUrl) {
    return cachedCustomBaseUrl;
  }

  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, "");
  }

  // Derive host IP from Expo dev server when running on physical devices / LAN
  const hostUri =
    Constants.expoConfig?.hostUri ||
    Constants.manifest2?.extra?.expoGo?.debuggerHost ||
    Constants.manifest?.debuggerHost;

  if (hostUri) {
    const host = hostUri.split(":")[0];
    const isTunnelHost =
      host.endsWith(".exp.direct") ||
      host.includes("ngrok") ||
      host.endsWith(".trycloudflare.com");
    if (host && host !== "localhost" && host !== "127.0.0.1" && !isTunnelHost) {
      return `http://${host}:5000/api`;
    }
  }

  if (Platform.OS === "android") {
    return "http://10.0.2.2:5000/api";
  }

  return "http://localhost:5000/api";
};

export const getSocketUrl = () => {
  return getApiBaseUrl().replace(/\/api\/?$/, "");
};

/** Returns true when a fetch failure came from a transient socket/network abort. */
export const isTransientNetworkError = (err) => {
  const msg = String(err?.message || err || "");
  return (
    msg.includes("SocketException") ||
    msg.includes("Software caused connection abort") ||
    msg.includes("Network request failed") ||
    msg.includes("Failed to fetch") ||
    msg.includes("Request timed out") ||
    msg.includes("AbortError")
  );
};

export const isAuthOrTransientError = (err) =>
  Boolean(err?.isAuthError || err?.status === 401 || isTransientNetworkError(err));

/** Polls on an interval only while the app is active, refreshing immediately on resume. */
export const startForegroundPolling = (callback, intervalMs = 30000) => {
  const interval = setInterval(() => {
    if (AppState.currentState === "active") {
      callback();
    }
  }, intervalMs);

  const subscription = AppState.addEventListener("change", (nextState) => {
    if (nextState === "active") {
      callback();
    }
  });

  return () => {
    clearInterval(interval);
    subscription?.remove();
  };
};

const getSuccessMessage = (url, method) => {
  const lowercaseUrl = url.toLowerCase();

  if (method === "DELETE") {
    return "Delete action successful";
  }

  if (lowercaseUrl.includes("/orders")) {
    if (lowercaseUrl.includes("/assign-agent")) {
      return "Agent assigned successfully";
    }
    if (lowercaseUrl.includes("/feedback")) {
      return "Delivery feedback submitted";
    }
    if (lowercaseUrl.includes("/status")) {
      return "Order status updated successful";
    }
    if (lowercaseUrl.includes("/estimate") || lowercaseUrl.includes("/chat/")) {
      return null;
    }
    return "Order placed successful";
  }

  if (lowercaseUrl.includes("/customers")) {
    return method === "POST" ? "Customer added successful" : "Customer updated successful";
  }

  if (lowercaseUrl.includes("/agents")) {
    if (lowercaseUrl.includes("/availability")) {
      return "Agent status updated successful";
    }
    return method === "POST" ? "Agent onboarding successful" : "Agent details updated successful";
  }

  if (lowercaseUrl.includes("/agent-dashboard/availability")) {
    return "Availability status updated";
  }

  if (lowercaseUrl.includes("/agent-dashboard/location")) {
    return null;
  }

  if (lowercaseUrl.includes("/agent-dashboard/profile")) {
    return "Profile updated successfully";
  }

  if (lowercaseUrl.includes("/agent-dashboard/orders") && lowercaseUrl.includes("/status")) {
    return "Delivery status updated";
  }

  if (lowercaseUrl.includes("/rates")) {
    return "AI pricing policy updated";
  }

  if (lowercaseUrl.includes("/auth/change-password")) {
    return "Password updated successfully";
  }

  if (lowercaseUrl.includes("/auth/activate-agent")) {
    return "Password set successfully";
  }

  return "Action successful";
};

const fetchWithTimeout = async (url, options = {}, timeoutMs = 18000) => {
  if (options.signal) {
    return fetch(url, options);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error("Request timed out");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
};

const customFetch = async (url, options = {}) => {
  const method = (options.method || "GET").toUpperCase();
  let response;
  try {
    response = await fetchWithTimeout(url, options);
  } catch (err) {
    if (method === "GET" && isTransientNetworkError(err)) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      response = await fetchWithTimeout(url, options);
    } else {
      throw err;
    }
  }

  if (
    response.ok &&
    ["POST", "PUT", "DELETE", "PATCH"].includes(method) &&
    !url.includes("/auth/login") &&
    !url.includes("/ai-agent/chat")
  ) {
    const message = url.includes("/ai-agent/recommendations")
      ? "Recommendation decision saved"
      : getSuccessMessage(url, method);
    if (message) {
      showToast(message, "success");
    }
  }

  return response;
};

const getHeaders = async () => {
  const token = await AsyncStorage.getItem("token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

const handleResponse = async (response) => {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) {
      await AsyncStorage.removeItem("token");
      await AsyncStorage.removeItem("user");
      if (unauthorizedListener) {
        unauthorizedListener();
      }
      const authErr = new Error(data.message || "Session expired. Please log in again.");
      authErr.isAuthError = true;
      authErr.status = 401;
      throw authErr;
    }
    const err = new Error(data.message || `API error: ${response.status}`);
    err.status = response.status;
    throw err;
  }
  return data;
};

export const api = {
  // Config
  getConfig: async () => {
    const response = await customFetch(`${getApiBaseUrl()}/config`, {
      method: "GET",
      headers: { "Content-Type": "application/json" },
    });
    return handleResponse(response);
  },

  // Auth
  login: async (email, password, coords = null) => {
    const body = { email, password };
    if (coords?.latitude != null && coords?.longitude != null) {
      body.latitude = Number(coords.latitude);
      body.longitude = Number(coords.longitude);
    }
    const response = await customFetch(`${getApiBaseUrl()}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return handleResponse(response);
  },

  activateAgent: async (email, password) => {
    const response = await customFetch(`${getApiBaseUrl()}/auth/activate-agent`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    return handleResponse(response);
  },

  changePassword: async (currentPassword, newPassword) => {
    const response = await customFetch(`${getApiBaseUrl()}/auth/change-password`, {
      method: "POST",
      headers: await getHeaders(),
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    return handleResponse(response);
  },

  // Orders
  getOrders: async (params = {}) => {
    const pairs = Object.entries(params)
      .filter(([_, v]) => v !== undefined && v !== null && v !== "")
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
    const queryString = pairs.join("&");
    const response = await customFetch(`${getApiBaseUrl()}/orders${queryString ? `?${queryString}` : ""}`, {
      method: "GET",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  getOrderById: async (id) => {
    const response = await customFetch(`${getApiBaseUrl()}/orders/${id}`, {
      method: "GET",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  getOrderEta: async (id, refresh = false) => {
    const query = refresh ? "?refresh=true" : "";
    const response = await customFetch(`${getApiBaseUrl()}/orders/${id}/eta${query}`, {
      method: "GET",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  getOrderChat: async (id, channel = null) => {
    const query = channel ? `?channel=${encodeURIComponent(channel)}` : "";
    const response = await customFetch(`${getApiBaseUrl()}/orders/${id}/chat${query}`, {
      method: "GET",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  postOrderChatMessage: async (id, { content = "", quickActionKey = null, channel = null } = {}) => {
    const response = await customFetch(`${getApiBaseUrl()}/orders/${id}/chat/messages`, {
      method: "POST",
      headers: await getHeaders(),
      body: JSON.stringify({ content, quickActionKey, channel }),
    });
    return handleResponse(response);
  },

  createOrder: async (orderData) => {
    const response = await customFetch(`${getApiBaseUrl()}/orders`, {
      method: "POST",
      headers: await getHeaders(),
      body: JSON.stringify(orderData),
    });
    return handleResponse(response);
  },

  estimateOrderCharges: async (orderData) => {
    const response = await customFetch(`${getApiBaseUrl()}/orders/estimate`, {
      method: "POST",
      headers: await getHeaders(),
      body: JSON.stringify(orderData),
    });
    return handleResponse(response);
  },

  detectOrderDimensions: async ({
    imageBase64,
    mimeType = "image/jpeg",
    notes = "",
    strictLiveCheck = false,
  }) => {
    const response = await customFetch(`${getApiBaseUrl()}/orders/detect-dimensions`, {
      method: "POST",
      headers: await getHeaders(),
      body: JSON.stringify({ imageBase64, mimeType, notes, strictLiveCheck }),
    });
    return handleResponse(response);
  },

  // Admin Dashboard & Order Actions
  getDashboardData: async () => {
    const response = await customFetch(`${getApiBaseUrl()}/admin/dashboard`, {
      method: "GET",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  getLogisticsInsights: async (refresh = false) => {
    const q = refresh ? "?refresh=1" : "";
    const response = await customFetch(`${getApiBaseUrl()}/admin/ai-agent/insights${q}`, {
      method: "GET",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  askLogisticsAgent: async ({ question, history = [] }) => {
    const response = await customFetch(`${getApiBaseUrl()}/admin/ai-agent/chat`, {
      method: "POST",
      headers: await getHeaders(),
      body: JSON.stringify({ question, history }),
    });
    return handleResponse(response);
  },

  decideLogisticsRecommendation: async (key, { status, note = "" }) => {
    const response = await customFetch(
      `${getApiBaseUrl()}/admin/ai-agent/recommendations/${encodeURIComponent(key)}/decision`,
      {
        method: "POST",
        headers: await getHeaders(),
        body: JSON.stringify({ status, note }),
      }
    );
    return handleResponse(response);
  },

  getAgentRecommendations: async (orderId) => {
    const response = await customFetch(`${getApiBaseUrl()}/orders/${orderId}/agent-recommendations`, {
      method: "GET",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  assignAgent: async (orderId, agentId, options = {}) => {
    const body = {
      agentId: agentId === "auto" ? "auto" : Number(agentId),
    };
    if (options.override !== undefined) body.override = Boolean(options.override);
    if (options.overrideReason) body.overrideReason = options.overrideReason;

    const response = await customFetch(`${getApiBaseUrl()}/orders/${orderId}/assign-agent`, {
      method: "PATCH",
      headers: await getHeaders(),
      body: JSON.stringify(body),
    });
    return handleResponse(response);
  },

  submitOrderFeedback: async (orderId, rating, feedback = "") => {
    const response = await customFetch(`${getApiBaseUrl()}/orders/${orderId}/feedback`, {
      method: "PATCH",
      headers: await getHeaders(),
      body: JSON.stringify({ rating: Number(rating), feedback }),
    });
    return handleResponse(response);
  },

  updateOrderStatus: async (orderId, status, remarks = "", confirmation = {}) => {
    const response = await customFetch(`${getApiBaseUrl()}/orders/${orderId}/status`, {
      method: "PATCH",
      headers: await getHeaders(),
      body: JSON.stringify({ status, remarks, ...confirmation }),
    });
    return handleResponse(response);
  },

  updateOrderPrice: async (orderId, { deliveryCharge, codCharge, remarks = "" }) => {
    const response = await customFetch(`${getApiBaseUrl()}/orders/${orderId}/price`, {
      method: "PATCH",
      headers: await getHeaders(),
      body: JSON.stringify({
        deliveryCharge: Number(deliveryCharge),
        codCharge: codCharge !== undefined && codCharge !== "" ? Number(codCharge) : undefined,
        remarks,
      }),
    });
    return handleResponse(response);
  },

  // Customers
  getCustomers: async () => {
    const response = await customFetch(`${getApiBaseUrl()}/customers`, {
      method: "GET",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  getCustomerById: async (id) => {
    const response = await customFetch(`${getApiBaseUrl()}/customers/${id}`, {
      method: "GET",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  createCustomer: async (customerData) => {
    const response = await customFetch(`${getApiBaseUrl()}/customers`, {
      method: "POST",
      headers: await getHeaders(),
      body: JSON.stringify(customerData),
    });
    return handleResponse(response);
  },

  updateCustomer: async (id, customerData) => {
    const response = await customFetch(`${getApiBaseUrl()}/customers/${id}`, {
      method: "PUT",
      headers: await getHeaders(),
      body: JSON.stringify(customerData),
    });
    return handleResponse(response);
  },

  deleteCustomer: async (id) => {
    const response = await customFetch(`${getApiBaseUrl()}/customers/${id}`, {
      method: "DELETE",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  // Agents (Admin CRUD)
  getAgents: async () => {
    const response = await customFetch(`${getApiBaseUrl()}/agents`, {
      method: "GET",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  getAgentById: async (id) => {
    const response = await customFetch(`${getApiBaseUrl()}/agents/${id}`, {
      method: "GET",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  createAgent: async (agentData) => {
    const response = await customFetch(`${getApiBaseUrl()}/agents`, {
      method: "POST",
      headers: await getHeaders(),
      body: JSON.stringify(agentData),
    });
    return handleResponse(response);
  },

  updateAgent: async (id, agentData) => {
    const response = await customFetch(`${getApiBaseUrl()}/agents/${id}`, {
      method: "PUT",
      headers: await getHeaders(),
      body: JSON.stringify(agentData),
    });
    return handleResponse(response);
  },

  deleteAgent: async (id) => {
    const response = await customFetch(`${getApiBaseUrl()}/agents/${id}`, {
      method: "DELETE",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  adminUpdateAgentAvailability: async (id, availability) => {
    const response = await customFetch(`${getApiBaseUrl()}/agents/${id}/availability`, {
      method: "PATCH",
      headers: await getHeaders(),
      body: JSON.stringify({ availability: Boolean(availability) }),
    });
    return handleResponse(response);
  },

  // AI Pricing Agent
  getAiPricingPolicy: async () => {
    const response = await customFetch(`${getApiBaseUrl()}/rates/ai-policy`, {
      method: "GET",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  updateAiPricingPolicy: async (policyData) => {
    const response = await customFetch(`${getApiBaseUrl()}/rates/ai-policy`, {
      method: "PUT",
      headers: await getHeaders(),
      body: JSON.stringify(policyData),
    });
    return handleResponse(response);
  },

  resetAiPricingPolicy: async () => {
    const response = await customFetch(`${getApiBaseUrl()}/rates/ai-policy/reset`, {
      method: "POST",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  simulateAiPricing: async (simData) => {
    const response = await customFetch(`${getApiBaseUrl()}/rates/ai-simulate`, {
      method: "POST",
      headers: await getHeaders(),
      body: JSON.stringify(simData),
    });
    return handleResponse(response);
  },

  // Agent Dashboard Endpoints
  getAgentProfile: async () => {
    const response = await customFetch(`${getApiBaseUrl()}/agent-dashboard/profile`, {
      method: "GET",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  updateAgentProfile: async (profileData) => {
    const response = await customFetch(`${getApiBaseUrl()}/agent-dashboard/profile`, {
      method: "PUT",
      headers: await getHeaders(),
      body: JSON.stringify(profileData),
    });
    return handleResponse(response);
  },

  updateAgentAvailability: async (availability, coords = null) => {
    const response = await customFetch(`${getApiBaseUrl()}/agent-dashboard/availability`, {
      method: "PATCH",
      headers: await getHeaders(),
      body: JSON.stringify({
        availability: Boolean(availability),
        latitude: coords?.latitude,
        longitude: coords?.longitude,
      }),
    });
    return handleResponse(response);
  },

  getLiveMap: async () => {
    const response = await customFetch(`${getApiBaseUrl()}/admin/live-map`, {
      method: "GET",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  updateAgentLocation: async (latitude, longitude, orderId = null) => {
    const response = await customFetch(`${getApiBaseUrl()}/agent-dashboard/location`, {
      method: "PATCH",
      headers: await getHeaders(),
      body: JSON.stringify({ latitude, longitude, orderId }),
    });
    return handleResponse(response);
  },

  getAgentOrders: async () => {
    const response = await customFetch(`${getApiBaseUrl()}/agent-dashboard/orders`, {
      method: "GET",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  getAgentOrderById: async (id) => {
    const response = await customFetch(`${getApiBaseUrl()}/agent-dashboard/orders/${id}`, {
      method: "GET",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },

  updateAgentOrderStatus: async (id, status, remarks = "", confirmation = {}) => {
    const response = await customFetch(`${getApiBaseUrl()}/agent-dashboard/orders/${id}/status`, {
      method: "PATCH",
      headers: await getHeaders(),
      body: JSON.stringify({ status, remarks, ...confirmation }),
    });
    return handleResponse(response);
  },

  getAgentNotifications: async () => {
    const response = await customFetch(`${getApiBaseUrl()}/agent-dashboard/notifications`, {
      method: "GET",
      headers: await getHeaders(),
    });
    return handleResponse(response);
  },
};
