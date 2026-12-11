import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Modal,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from "react-native";
import {
  Truck,
  Phone,
  MapPin,
  UserPlus,
  Edit2,
  Trash2,
  Search,
} from "lucide-react-native";
import { api } from "../../utils/api";
import StatusBadge from "../StatusBadge";
import { SelectField, SelectPickerModal } from "../SelectPickerModal";

const VEHICLE_OPTIONS = [
  { value: "BIKE", label: "Bike" },
  { value: "SCOOTER", label: "Scooter" },
  { value: "CAR", label: "Car" },
  { value: "VAN", label: "Van" },
];

export default function AdminAgentsModule({
  theme,
  openCreateTrigger = false,
  onResetCreateTrigger,
}) {
  const [agents, setAgents] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [availabilityFilter, setAvailabilityFilter] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState(null);

  const [newAgent, setNewAgent] = useState({
    firstName: "",
    lastName: "",
    email: "",
    password: "AgentPassword123",
    phone: "",
    vehicleNumber: "",
    vehicleType: "BIKE",
    licenseNumber: "",
  });
  const [editForm, setEditForm] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    vehicleNumber: "",
    vehicleType: "BIKE",
    licenseNumber: "",
  });
  const [errorMessage, setErrorMessage] = useState("");
  const [activePicker, setActivePicker] = useState(null);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (openCreateTrigger) {
      setErrorMessage("");
      setCreateOpen(true);
      if (onResetCreateTrigger) onResetCreateTrigger();
    }
  }, [openCreateTrigger]);

  async function loadData() {
    try {
      setLoading(true);
      const [agentsRes, ordersRes] = await Promise.all([
        api.getAgents(),
        api.getOrders({ limit: 1000 }),
      ]);
      if (agentsRes.success) setAgents(agentsRes.data);
      if (ordersRes.success) setOrders(ordersRes.data.orders);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  const getAgentStats = (agentId) => {
    const driverOrders = orders.filter((o) => o.assignedAgentId === agentId);
    const todayStr = new Date().toDateString();
    const assignedToday = driverOrders.filter(
      (o) => new Date(o.createdAt).toDateString() === todayStr
    ).length;
    const completed = driverOrders.filter((o) => o.status === "DELIVERED").length;
    const failed = driverOrders.filter((o) => o.status === "FAILED").length;
    const active = driverOrders.filter(
      (o) => o.status !== "DELIVERED" && o.status !== "FAILED"
    ).length;
    const rate =
      completed + failed > 0
        ? Math.round((completed / (completed + failed)) * 100)
        : 100;
    return { assignedToday, completed, failed, active, successRate: rate };
  };

  const handleCreateAgent = async () => {
    setErrorMessage("");
    if (
      !newAgent.firstName.trim() ||
      !newAgent.lastName.trim() ||
      !newAgent.email.trim() ||
      !newAgent.phone.trim() ||
      !newAgent.vehicleNumber.trim() ||
      !newAgent.licenseNumber.trim()
    ) {
      setErrorMessage("Please fill in all fields.");
      return;
    }

    try {
      const res = await api.createAgent(newAgent);
      if (res.success) {
        setCreateOpen(false);
        setNewAgent({
          firstName: "",
          lastName: "",
          email: "",
          password: "AgentPassword123",
          phone: "",
          vehicleNumber: "",
          vehicleType: "BIKE",
          licenseNumber: "",
        });
        loadData();
      }
    } catch (err) {
      setErrorMessage(err.message || "Failed to create agent.");
    }
  };

  const handleEditAgent = async () => {
    setErrorMessage("");
    try {
      const res = await api.updateAgent(selectedAgent.id, editForm);
      if (res.success) {
        setEditOpen(false);
        loadData();
      }
    } catch (err) {
      setErrorMessage(err.message || "Failed to update agent.");
    }
  };

  const handleToggleAvailability = async (agent) => {
    try {
      const newAvail = !agent.agentProfile?.availability;
      const res = await api.adminUpdateAgentAvailability(agent.id, newAvail);
      if (res.success) loadData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleDisableAgent = (agent) => {
    Alert.alert(
      "Agent Status",
      `Are you sure you want to ${agent.isActive ? "deactivate" : "activate"} agent ${
        agent.firstName
      } ${agent.lastName}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Confirm",
          style: "destructive",
          onPress: async () => {
            try {
              if (agent.isActive) {
                const res = await api.deleteAgent(agent.id);
                if (res.success) loadData();
              } else {
                const res = await api.updateAgent(agent.id, {
                  firstName: agent.firstName,
                  lastName: agent.lastName,
                  phone: agent.phone,
                  vehicleNumber: agent.agentProfile?.vehicleNumber || "",
                  vehicleType: agent.agentProfile?.vehicleType || "BIKE",
                  licenseNumber: agent.agentProfile?.licenseNumber || "",
                  isActive: true,
                });
                if (res.success) loadData();
              }
            } catch (err) {
              Alert.alert("Error", err.message || "Error changing agent state.");
            }
          },
        },
      ]
    );
  };

  const filteredAgents = agents.filter((a) => {
    const fullName = `${a.firstName} ${a.lastName}`.toLowerCase();
    const queryMatch = fullName.includes(searchQuery.toLowerCase());
    let availMatch = true;
    if (availabilityFilter === "online") availMatch = a.agentProfile?.availability === true;
    else if (availabilityFilter === "busy") availMatch = a.agentProfile?.availability === false;
    return queryMatch && availMatch;
  });

  const pickerConfig = (() => {
    switch (activePicker) {
      case "availFilter":
        return {
          title: "Filter by Status",
          options: [
            { value: "", label: "All Statuses" },
            { value: "online", label: "Online / Available" },
            { value: "busy", label: "Busy / Inactive" },
          ],
          selectedValue: availabilityFilter,
          onSelect: setAvailabilityFilter,
        };
      case "newVehicle":
        return {
          title: "Vehicle Type",
          options: VEHICLE_OPTIONS,
          selectedValue: newAgent.vehicleType,
          onSelect: (v) => setNewAgent({ ...newAgent, vehicleType: v }),
        };
      case "editVehicle":
        return {
          title: "Vehicle Type",
          options: VEHICLE_OPTIONS,
          selectedValue: editForm.vehicleType,
          onSelect: (v) => setEditForm({ ...editForm, vehicleType: v }),
        };
      default:
        return null;
    }
  })();

  return (
    <View style={{ gap: 16 }}>
      <View style={styles.titleSection}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>
            Delivery Fleet
          </Text>
          <Text style={[styles.pageSub, { color: theme.textMuted }]}>
            Oversee couriers, dispatch availability states, and track delivery stats
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
          onPress={() => {
            setErrorMessage("");
            setCreateOpen(true);
          }}
        >
          <UserPlus size={15} color={theme.textActiveItem} />
          <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 12 }}>
            Add Delivery Agent
          </Text>
        </TouchableOpacity>
      </View>

      {/* Scoreboard Widgets */}
      <View style={styles.scoreRow}>
        <View style={[styles.scoreCard, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
          <Text style={{ fontSize: 11, color: theme.textMuted, fontWeight: "600" }}>
            Total Drivers
          </Text>
          <Text style={{ fontSize: 22, fontWeight: "800", color: theme.textPrimary, marginTop: 4 }}>
            {agents.length}
          </Text>
        </View>
        <View style={[styles.scoreCard, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
          <Text style={{ fontSize: 11, color: theme.textMuted, fontWeight: "600" }}>
            Online / Available
          </Text>
          <Text style={{ fontSize: 22, fontWeight: "800", color: theme.status.DELIVERED.dot, marginTop: 4 }}>
            {agents.filter((a) => a.agentProfile?.availability).length}
          </Text>
        </View>
        <View style={[styles.scoreCard, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
          <Text style={{ fontSize: 11, color: theme.textMuted, fontWeight: "600" }}>
            Busy / Active
          </Text>
          <Text style={{ fontSize: 22, fontWeight: "800", color: theme.status.PENDING.dot, marginTop: 4 }}>
            {agents.filter((a) => !a.agentProfile?.availability).length}
          </Text>
        </View>
      </View>

      {/* Filter & Search Bar */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 10 },
        ]}
      >
        <View
          style={[
            styles.searchBox,
            { backgroundColor: theme.bgApp, borderColor: theme.border },
          ]}
        >
          <Search size={16} color={theme.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: theme.textPrimary }]}
            placeholder="Search driver by name..."
            placeholderTextColor={theme.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>

        <View style={styles.row2}>
          <View style={{ flex: 1 }}>
            <SelectField
              valueLabel={
                availabilityFilter === "online"
                  ? "Online / Available"
                  : availabilityFilter === "busy"
                  ? "Busy / Inactive"
                  : "All Statuses"
              }
              onPress={() => setActivePicker("availFilter")}
              theme={theme}
            />
          </View>
        </View>
      </View>

      {/* Driver Cards */}
      {loading ? (
        <View style={{ paddingVertical: 36, alignItems: "center" }}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      ) : filteredAgents.length === 0 ? (
        <Text style={{ textAlign: "center", paddingVertical: 32, color: theme.textMuted, fontSize: 13 }}>
          No delivery agents found matching these criteria.
        </Text>
      ) : (
        <View style={{ gap: 14 }}>
          {filteredAgents.map((agent) => {
            const stats = getAgentStats(agent.id);
            const isOnline = !!agent.agentProfile?.availability;
            return (
              <View
                key={agent.id}
                style={[
                  styles.card,
                  {
                    backgroundColor: theme.bgCard,
                    borderColor: theme.border,
                    gap: 12,
                    opacity: agent.isActive ? 1 : 0.6,
                  },
                ]}
              >
                <View style={styles.rowBetween}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
                    <View
                      style={[
                        styles.agentPhoto,
                        { backgroundColor: theme.primaryLight, borderColor: theme.border },
                      ]}
                    >
                      <Text style={{ fontWeight: "800", fontSize: 16, color: theme.primary }}>
                        {agent.firstName ? agent.firstName[0].toUpperCase() : "A"}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: "700", color: theme.textPrimary }}>
                        {agent.firstName} {agent.lastName}
                      </Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
                        <Phone size={11} color={theme.textMuted} />
                        <Text style={{ fontSize: 11, color: theme.textMuted }}>{agent.phone}</Text>
                      </View>
                    </View>
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.availPill,
                      { backgroundColor: theme.bgApp, borderColor: theme.border },
                    ]}
                    onPress={() => handleToggleAvailability(agent)}
                  >
                    <View
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 4,
                        backgroundColor: isOnline ? theme.status.DELIVERED.dot : theme.textMuted,
                      }}
                    />
                    <Text style={{ fontSize: 11, fontWeight: "700", color: theme.textPrimary }}>
                      {isOnline ? "Online" : "Offline"}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  <View
                    style={[
                      styles.metaBadge,
                      { backgroundColor: theme.bgApp, borderColor: theme.border },
                    ]}
                  >
                    <Truck size={12} color={theme.textMuted} />
                    <Text style={{ fontSize: 11, fontWeight: "600", color: theme.textSecondary }}>
                      {agent.agentProfile?.vehicleType} (
                      {agent.agentProfile?.vehicleNumber || "N/A"})
                    </Text>
                  </View>
                </View>

                <View style={styles.rowBetween}>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    Today's Load:{" "}
                    <Text style={{ fontWeight: "800", color: theme.textPrimary }}>
                      {stats.assignedToday} Jobs
                    </Text>
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    SLA Rate:{" "}
                    <Text
                      style={{
                        fontWeight: "800",
                        color:
                          stats.successRate >= 80
                            ? theme.status.DELIVERED.dot
                            : stats.successRate >= 50
                            ? theme.status.PENDING.dot
                            : theme.status.FAILED.dot,
                      }}
                    >
                      {stats.successRate}%
                    </Text>
                  </Text>
                </View>

                <View
                  style={[
                    styles.scorecard,
                    { backgroundColor: theme.bgApp, borderColor: theme.border },
                  ]}
                >
                  <View style={styles.scoreCol}>
                    <Text style={{ fontSize: 10, fontWeight: "700", color: theme.textMuted }}>
                      DELIVERED
                    </Text>
                    <Text style={{ fontSize: 15, fontWeight: "800", color: theme.status.DELIVERED.dot }}>
                      {stats.completed}
                    </Text>
                  </View>
                  <View style={[styles.vSep, { backgroundColor: theme.border }]} />
                  <View style={styles.scoreCol}>
                    <Text style={{ fontSize: 10, fontWeight: "700", color: theme.textMuted }}>
                      FAILED
                    </Text>
                    <Text style={{ fontSize: 15, fontWeight: "800", color: theme.status.FAILED.dot }}>
                      {stats.failed}
                    </Text>
                  </View>
                  <View style={[styles.vSep, { backgroundColor: theme.border }]} />
                  <View style={styles.scoreCol}>
                    <Text style={{ fontSize: 10, fontWeight: "700", color: theme.textMuted }}>
                      ACTIVE
                    </Text>
                    <Text style={{ fontSize: 15, fontWeight: "800", color: theme.primary }}>
                      {stats.active}
                    </Text>
                  </View>
                </View>

                <View style={styles.rowBetween}>
                  <StatusBadge
                    status={agent.isActive ? "DELIVERED" : "FAILED"}
                    theme={theme}
                  />
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <TouchableOpacity
                      style={[styles.iconBtn, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
                      onPress={() => {
                        setSelectedAgent(agent);
                        setEditForm({
                          firstName: agent.firstName,
                          lastName: agent.lastName,
                          phone: agent.phone,
                          vehicleNumber: agent.agentProfile?.vehicleNumber || "",
                          vehicleType: agent.agentProfile?.vehicleType || "BIKE",
                          licenseNumber: agent.agentProfile?.licenseNumber || "",
                        });
                        setErrorMessage("");
                        setEditOpen(true);
                      }}
                    >
                      <Edit2 size={14} color={theme.textSecondary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.iconBtn,
                        {
                          backgroundColor: theme.status.FAILED.bg,
                          borderColor: "rgba(239, 68, 68, 0.2)",
                        },
                      ]}
                      onPress={() => handleDisableAgent(agent)}
                    >
                      <Trash2 size={14} color={theme.status.FAILED.text} />
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* Add Agent Modal */}
      <Modal
        visible={createOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCreateOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                Onboard Fleet Agent
              </Text>
              <TouchableOpacity onPress={() => setCreateOpen(false)}>
                <Text style={{ fontSize: 16, color: theme.textMuted }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 450 }} contentContainerStyle={{ padding: 16, gap: 12 }}>
              {!!errorMessage && (
                <View style={[styles.errBox, { backgroundColor: theme.status.FAILED.bg }]}>
                  <Text style={{ color: theme.status.FAILED.text, fontSize: 12, fontWeight: "600" }}>
                    {errorMessage}
                  </Text>
                </View>
              )}

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>First Name *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    value={newAgent.firstName}
                    onChangeText={(v) => setNewAgent({ ...newAgent, firstName: v })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Last Name *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    value={newAgent.lastName}
                    onChangeText={(v) => setNewAgent({ ...newAgent, lastName: v })}
                  />
                </View>
              </View>

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Email Address *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    value={newAgent.email}
                    onChangeText={(v) => setNewAgent({ ...newAgent, email: v })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Phone Number *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    keyboardType="phone-pad"
                    value={newAgent.phone}
                    onChangeText={(v) => setNewAgent({ ...newAgent, phone: v })}
                  />
                </View>
              </View>

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <SelectField
                    label="Vehicle Type *"
                    valueLabel={
                      VEHICLE_OPTIONS.find((v) => v.value === newAgent.vehicleType)?.label
                    }
                    onPress={() => setActivePicker("newVehicle")}
                    theme={theme}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Vehicle Number *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    placeholder="e.g., MH-12-AB-1234"
                    placeholderTextColor={theme.textMuted}
                    value={newAgent.vehicleNumber}
                    onChangeText={(v) => setNewAgent({ ...newAgent, vehicleNumber: v })}
                  />
                </View>
              </View>

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Driver License No. *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    placeholder="e.g., MH1420110012345"
                    placeholderTextColor={theme.textMuted}
                    value={newAgent.licenseNumber}
                    onChangeText={(v) => setNewAgent({ ...newAgent, licenseNumber: v })}
                  />
                </View>
              </View>
            </ScrollView>

            <View style={[styles.modalFooter, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                style={[styles.secondaryBtn, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
                onPress={() => setCreateOpen(false)}
              >
                <Text style={{ color: theme.textSecondary, fontWeight: "600", fontSize: 12 }}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                onPress={handleCreateAgent}
              >
                <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 12 }}>
                  Onboard Agent
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Edit Agent Modal */}
      <Modal
        visible={editOpen && !!selectedAgent}
        transparent
        animationType="fade"
        onRequestClose={() => setEditOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                Modify Agent - {selectedAgent?.firstName}
              </Text>
              <TouchableOpacity onPress={() => setEditOpen(false)}>
                <Text style={{ fontSize: 16, color: theme.textMuted }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 450 }} contentContainerStyle={{ padding: 16, gap: 12 }}>
              {!!errorMessage && (
                <View style={[styles.errBox, { backgroundColor: theme.status.FAILED.bg }]}>
                  <Text style={{ color: theme.status.FAILED.text, fontSize: 12, fontWeight: "600" }}>
                    {errorMessage}
                  </Text>
                </View>
              )}

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>First Name *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    value={editForm.firstName}
                    onChangeText={(v) => setEditForm({ ...editForm, firstName: v })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Last Name *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    value={editForm.lastName}
                    onChangeText={(v) => setEditForm({ ...editForm, lastName: v })}
                  />
                </View>
              </View>

              <View>
                <Text style={[styles.label, { color: theme.textSecondary }]}>Phone Number *</Text>
                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                  ]}
                  keyboardType="phone-pad"
                  value={editForm.phone}
                  onChangeText={(v) => setEditForm({ ...editForm, phone: v })}
                />
              </View>

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <SelectField
                    label="Vehicle Type *"
                    valueLabel={
                      VEHICLE_OPTIONS.find((v) => v.value === editForm.vehicleType)?.label
                    }
                    onPress={() => setActivePicker("editVehicle")}
                    theme={theme}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Vehicle Number *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    value={editForm.vehicleNumber}
                    onChangeText={(v) => setEditForm({ ...editForm, vehicleNumber: v })}
                  />
                </View>
              </View>

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Driver License No. *</Text>
                  <TextInput
                    style={[
                      styles.input,
                      { backgroundColor: theme.bgApp, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                    value={editForm.licenseNumber}
                    onChangeText={(v) => setEditForm({ ...editForm, licenseNumber: v })}
                  />
                </View>
              </View>
            </ScrollView>

            <View style={[styles.modalFooter, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                style={[styles.secondaryBtn, { backgroundColor: theme.bgApp, borderColor: theme.border }]}
                onPress={() => setEditOpen(false)}
              >
                <Text style={{ color: theme.textSecondary, fontWeight: "600", fontSize: 12 }}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                onPress={handleEditAgent}
              >
                <Text style={{ color: theme.textActiveItem, fontWeight: "700", fontSize: 12 }}>
                  Save Changes
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {pickerConfig && (
        <SelectPickerModal
          visible={!!activePicker}
          title={pickerConfig.title}
          options={pickerConfig.options}
          selectedValue={pickerConfig.selectedValue}
          onSelect={pickerConfig.onSelect}
          onClose={() => setActivePicker(null)}
          theme={theme}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  titleSection: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
  },
  pageTitle: { fontSize: 22, fontWeight: "800", letterSpacing: -0.5 },
  pageSub: { fontSize: 12, marginTop: 2 },
  card: { padding: 16, borderRadius: 8, borderWidth: 1 },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 6,
  },
  secondaryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 6,
    borderWidth: 1,
  },
  scoreRow: { flexDirection: "row", gap: 10 },
  scoreCard: { flex: 1, padding: 12, borderRadius: 6, borderWidth: 1 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    height: 40,
  },
  searchInput: { flex: 1, fontSize: 13 },
  row2: { flexDirection: "row", gap: 10 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  agentPhoto: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  availPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 4,
    borderWidth: 1,
  },
  metaBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 4,
    borderWidth: 1,
  },
  scorecard: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderRadius: 6,
    borderWidth: 1,
  },
  scoreCol: { flex: 1, alignItems: "center" },
  vSep: { width: 1, height: 24 },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 4,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalCard: {
    width: "100%",
    maxWidth: 520,
    borderRadius: 8,
    borderWidth: 1,
    overflow: "hidden",
  },
  modalHeader: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  modalTitle: { fontSize: 15, fontWeight: "800" },
  modalFooter: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
  },
  label: { fontSize: 12, fontWeight: "700", marginBottom: 6 },
  input: {
    width: "100%",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 4,
    borderWidth: 1,
    fontSize: 13,
  },
  errBox: { padding: 10, borderRadius: 4 },
});
