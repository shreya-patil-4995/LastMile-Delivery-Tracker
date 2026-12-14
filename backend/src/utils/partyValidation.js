const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const createValidationError = (message) => {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
};

/**
 * Extracts and validates sender or receiver party fields from nested or flat payload keys.
 */
export const extractAndValidateParty = (data, role) => {
  const isSender = role === "sender";
  const label = isSender ? "Sender" : "Receiver";
  const nested = (isSender ? data?.sender : data?.receiver) || {};

  const rawName =
    nested.name ?? (isSender ? data?.senderName : data?.receiverName) ?? "";
  const rawPhone =
    nested.phone ??
    nested.contactNumber ??
    (isSender ? data?.senderPhone ?? data?.senderContact : data?.receiverPhone ?? data?.receiverContact) ??
    "";
  const rawEmail =
    nested.email ?? (isSender ? data?.senderEmail : data?.receiverEmail) ?? "";
  const rawAddress =
    nested.address ??
    (isSender
      ? data?.senderAddress ?? data?.pickupAddress
      : data?.receiverAddress ?? data?.dropAddress) ??
    "";

  const name = String(rawName).trim();
  const phone = String(rawPhone).trim();
  const email = String(rawEmail).trim().toLowerCase();
  const address = String(rawAddress).trim();

  if (name.length < 2) {
    throw createValidationError(`${label} full name is required (minimum 2 characters).`);
  }

  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) {
    throw createValidationError(`${label} contact number must contain 7 to 15 digits.`);
  }

  if (!EMAIL_REGEX.test(email)) {
    throw createValidationError(`Please provide a valid ${label.toLowerCase()} email address.`);
  }

  if (address.length < 4) {
    throw createValidationError(
      `Please provide a complete ${isSender ? "pickup" : "delivery"} address for the ${label.toLowerCase()}.`
    );
  }

  return { name, phone, email, address };
};

/**
 * Checks whether a CUSTOMER user is authorized to view/track an order as booker, sender, or receiver.
 */
export const isCustomerPartyOnOrder = (order, user) => {
  if (!order || !user) return false;
  if (Number(order.customerId) === Number(user.id)) return true;
  if (order.receiverCustomerId && Number(order.receiverCustomerId) === Number(user.id)) return true;
  const userEmail = String(user.email || "").trim().toLowerCase();
  if (!userEmail) return false;
  if (order.senderEmail && order.senderEmail.trim().toLowerCase() === userEmail) return true;
  if (order.receiverEmail && order.receiverEmail.trim().toLowerCase() === userEmail) return true;
  return false;
};
