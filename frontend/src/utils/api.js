const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const showToast = (message, type = "success") => {
  let container = document.getElementById("toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    container.style.cssText = `
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 9999;
      display: flex;
      flex-direction: column;
      gap: 12px;
      pointer-events: none;
    `;
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.className = `custom-toast ${type}`;
  toast.style.cssText = `
    min-width: 280px;
    max-width: 400px;
    padding: 12px 18px;
    border-radius: var(--radius-sm, 6px);
    background-color: var(--bg-card, #fff);
    border: 1px solid var(--border, #e4e4e7);
    color: var(--text-primary, #18181b);
    box-shadow: var(--shadow-lg, 0 10px 15px -3px rgba(0, 0, 0, 0.1));
    font-size: 0.85rem;
    font-weight: 600;
    display: flex;
    align-items: center;
    justify-content: space-between;
    pointer-events: auto;
    animation: toastFadeIn 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    transition: all 0.3s ease;
  `;

  if (type === "success") {
    toast.style.borderLeft = "4px solid var(--success, #10b981)";
  } else {
    toast.style.borderLeft = "4px solid var(--danger, #ef4444)";
  }

  toast.innerHTML = `
    <span>${message}</span>
    <button style="background: none; border: none; font-size: 0.95rem; cursor: pointer; color: var(--text-muted, #71717a); padding-left: 12px;">✕</button>
  `;

  toast.querySelector("button").onclick = () => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(10px)";
    setTimeout(() => toast.remove(), 300);
  };

  container.appendChild(toast);

  setTimeout(() => {
    if (toast.parentNode) {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(10px)";
      setTimeout(() => toast.remove(), 300);
    }
  }, 4000);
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
      return "Feedback submitted successfully";
    }
    if (lowercaseUrl.includes("/status")) {
      return "Order status updated successfully";
    }
    return "Order placed successfully";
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

  if (lowercaseUrl.includes("/rates")) {
    return "AI pricing policy updated";
  }

  return "Action successful";
};

const customFetch = async (url, options = {}) => {
  const method = options.method || "GET";
  const response = await window.fetch(url, options);
  
  if (
    response.ok &&
    ["POST", "PUT", "DELETE", "PATCH"].includes(method.toUpperCase()) &&
    !url.includes("/auth/login") &&
    !url.includes("/chat/") &&
    !url.includes("/ai-agent/chat")
  ) {
    const message = url.includes("/ai-agent/recommendations")
      ? "Recommendation decision saved"
      : getSuccessMessage(url, method);
    showToast(message, "success");
  }
  
  return response;
};

const fetch = customFetch;

const getHeaders = () => {
  const token = localStorage.getItem("token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

const handleResponse = async (response) => {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      // Force reload to send user back to the login overlay
      window.location.href = "/";
    }
    throw new Error(data.message || `API error: ${response.status}`);
  }
  return data;
};

export const api = {
  // Config
  getConfig: async () => {
    const response = await fetch(`${API_BASE_URL}/config`, {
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
    const response = await fetch(`${API_BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return handleResponse(response);
  },

  activateAgent: async (email, password) => {
    const response = await fetch(`${API_BASE_URL}/auth/activate-agent`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    return handleResponse(response);
  },

  changePassword: async (currentPassword, newPassword) => {
    const response = await fetch(`${API_BASE_URL}/auth/change-password`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    return handleResponse(response);
  },

  // Dashboard
  getDashboardData: async () => {
    const response = await fetch(`${API_BASE_URL}/admin/dashboard`, {
      method: "GET",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  getLogisticsInsights: async (refresh = false) => {
    const q = refresh ? "?refresh=1" : "";
    const response = await fetch(`${API_BASE_URL}/admin/ai-agent/insights${q}`, {
      method: "GET",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  askLogisticsAgent: async ({ question, history = [] }) => {
    const response = await fetch(`${API_BASE_URL}/admin/ai-agent/chat`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({ question, history }),
    });
    return handleResponse(response);
  },

  decideLogisticsRecommendation: async (key, { status, note = "" }) => {
    const response = await fetch(
      `${API_BASE_URL}/admin/ai-agent/recommendations/${encodeURIComponent(key)}/decision`,
      {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({ status, note }),
      }
    );
    return handleResponse(response);
  },

  // Orders
  getOrders: async (params = {}) => {
    const queryString = new URLSearchParams(
      Object.entries(params).filter(([_, v]) => v !== undefined && v !== null && v !== "")
    ).toString();
    const response = await fetch(`${API_BASE_URL}/orders?${queryString}`, {
      method: "GET",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  getOrderById: async (id) => {
    const response = await fetch(`${API_BASE_URL}/orders/${id}`, {
      method: "GET",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  getOrderEta: async (id, refresh = false) => {
    const query = refresh ? "?refresh=true" : "";
    const response = await fetch(`${API_BASE_URL}/orders/${id}/eta${query}`, {
      method: "GET",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  getOrderChat: async (id, channel = null) => {
    const query = channel ? `?channel=${encodeURIComponent(channel)}` : "";
    const response = await fetch(`${API_BASE_URL}/orders/${id}/chat${query}`, {
      method: "GET",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  postOrderChatMessage: async (id, { content = "", quickActionKey = null, channel = null } = {}) => {
    const response = await fetch(`${API_BASE_URL}/orders/${id}/chat/messages`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({ content, quickActionKey, channel }),
    });
    return handleResponse(response);
  },

  createOrder: async (orderData) => {
    const response = await fetch(`${API_BASE_URL}/orders`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(orderData),
    });
    return handleResponse(response);
  },

  estimateOrderCharges: async (orderData) => {
    const response = await fetch(`${API_BASE_URL}/orders/estimate`, {
      method: "POST",
      headers: getHeaders(),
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
    const response = await fetch(`${API_BASE_URL}/orders/detect-dimensions`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({ imageBase64, mimeType, notes, strictLiveCheck }),
    });
    return handleResponse(response);
  },

  getAgentRecommendations: async (orderId) => {
    const response = await fetch(`${API_BASE_URL}/orders/${orderId}/agent-recommendations`, {
      method: "GET",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  assignAgent: async (orderId, agentId, options = {}) => {
    const response = await fetch(`${API_BASE_URL}/orders/${orderId}/assign-agent`, {
      method: "PATCH",
      headers: getHeaders(),
      body: JSON.stringify({
        agentId: agentId === "auto" || !agentId ? "auto" : Number(agentId),
        override: Boolean(options.override),
        overrideReason: options.overrideReason || "",
      }),
    });
    return handleResponse(response);
  },

  submitOrderFeedback: async (orderId, rating, feedback = "") => {
    const response = await fetch(`${API_BASE_URL}/orders/${orderId}/feedback`, {
      method: "PATCH",
      headers: getHeaders(),
      body: JSON.stringify({ rating: Number(rating), feedback }),
    });
    return handleResponse(response);
  },

  updateOrderStatus: async (orderId, status, remarks = "", confirmation = {}) => {
    const response = await fetch(`${API_BASE_URL}/orders/${orderId}/status`, {
      method: "PATCH",
      headers: getHeaders(),
      body: JSON.stringify({ status, remarks, ...confirmation }),
    });
    return handleResponse(response);
  },

  updateOrderPrice: async (orderId, { deliveryCharge, codCharge, remarks = "" }) => {
    const response = await fetch(`${API_BASE_URL}/orders/${orderId}/price`, {
      method: "PATCH",
      headers: getHeaders(),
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
    const response = await fetch(`${API_BASE_URL}/customers`, {
      method: "GET",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  getCustomerById: async (id) => {
    const response = await fetch(`${API_BASE_URL}/customers/${id}`, {
      method: "GET",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  createCustomer: async (customerData) => {
    const response = await fetch(`${API_BASE_URL}/customers`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(customerData),
    });
    return handleResponse(response);
  },

  updateCustomer: async (id, customerData) => {
    const response = await fetch(`${API_BASE_URL}/customers/${id}`, {
      method: "PUT",
      headers: getHeaders(),
      body: JSON.stringify(customerData),
    });
    return handleResponse(response);
  },

  deleteCustomer: async (id) => {
    const response = await fetch(`${API_BASE_URL}/customers/${id}`, {
      method: "DELETE",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  // Agents
  getAgents: async () => {
    const response = await fetch(`${API_BASE_URL}/agents`, {
      method: "GET",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  getAgentById: async (id) => {
    const response = await fetch(`${API_BASE_URL}/agents/${id}`, {
      method: "GET",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  createAgent: async (agentData) => {
    const response = await fetch(`${API_BASE_URL}/agents`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(agentData),
    });
    return handleResponse(response);
  },

  updateAgent: async (id, agentData) => {
    const response = await fetch(`${API_BASE_URL}/agents/${id}`, {
      method: "PUT",
      headers: getHeaders(),
      body: JSON.stringify(agentData),
    });
    return handleResponse(response);
  },

  deleteAgent: async (id) => {
    const response = await fetch(`${API_BASE_URL}/agents/${id}`, {
      method: "DELETE",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  adminUpdateAgentAvailability: async (id, availability) => {
    const response = await fetch(`${API_BASE_URL}/agents/${id}/availability`, {
      method: "PATCH",
      headers: getHeaders(),
      body: JSON.stringify({ availability: Boolean(availability) }),
    });
    return handleResponse(response);
  },

  // AI Pricing Agent
  getAiPricingPolicy: async () => {
    const response = await fetch(`${API_BASE_URL}/rates/ai-policy`, {
      method: "GET",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  updateAiPricingPolicy: async (policyData) => {
    const response = await fetch(`${API_BASE_URL}/rates/ai-policy`, {
      method: "PUT",
      headers: getHeaders(),
      body: JSON.stringify(policyData),
    });
    return handleResponse(response);
  },

  resetAiPricingPolicy: async () => {
    const response = await fetch(`${API_BASE_URL}/rates/ai-policy/reset`, {
      method: "POST",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  simulateAiPricing: async (simData) => {
    const response = await fetch(`${API_BASE_URL}/rates/ai-simulate`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(simData),
    });
    return handleResponse(response);
  },

  // Agent Dashboard Endpoints
  getAgentProfile: async () => {
    const response = await fetch(`${API_BASE_URL}/agent-dashboard/profile`, {
      method: "GET",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  updateAgentProfile: async (profileData) => {
    const response = await fetch(`${API_BASE_URL}/agent-dashboard/profile`, {
      method: "PUT",
      headers: getHeaders(),
      body: JSON.stringify(profileData),
    });
    return handleResponse(response);
  },

  updateAgentAvailability: async (availability, coords = null) => {
    const response = await fetch(`${API_BASE_URL}/agent-dashboard/availability`, {
      method: "PATCH",
      headers: getHeaders(),
      body: JSON.stringify({
        availability: Boolean(availability),
        latitude: coords?.latitude,
        longitude: coords?.longitude,
      }),
    });
    return handleResponse(response);
  },

  updateAgentLocation: async (latitude, longitude, orderId = null) => {
    const response = await fetch(`${API_BASE_URL}/agent-dashboard/location`, {
      method: "PATCH",
      headers: getHeaders(),
      body: JSON.stringify({ latitude, longitude, orderId }),
    });
    return handleResponse(response);
  },

  getLiveMap: async () => {
    const response = await fetch(`${API_BASE_URL}/admin/live-map`, {
      method: "GET",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  getAgentOrders: async () => {
    const response = await fetch(`${API_BASE_URL}/agent-dashboard/orders`, {
      method: "GET",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  getAgentOrderById: async (id) => {
    const response = await fetch(`${API_BASE_URL}/agent-dashboard/orders/${id}`, {
      method: "GET",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },

  updateAgentOrderStatus: async (id, status, remarks = "", confirmation = {}) => {
    const response = await fetch(`${API_BASE_URL}/agent-dashboard/orders/${id}/status`, {
      method: "PATCH",
      headers: getHeaders(),
      body: JSON.stringify({ status, remarks, ...confirmation }),
    });
    return handleResponse(response);
  },

  getAgentNotifications: async () => {
    const response = await fetch(`${API_BASE_URL}/agent-dashboard/notifications`, {
      method: "GET",
      headers: getHeaders(),
    });
    return handleResponse(response);
  },
};
