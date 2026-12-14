import {
  getOrderChatService,
  postOrderChatMessageService,
} from "../services/deliveryChat.service.js";

export const getOrderChat = async (req, res) => {
  try {
    const data = await getOrderChatService(Number(req.params.id), req.user, {
      channel: req.query?.channel,
    });
    res.json({
      success: true,
      data,
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({
      success: false,
      message: err.message,
    });
  }
};

export const postOrderChatMessage = async (req, res) => {
  try {
    const io = req.app.get("io");
    const msg = await postOrderChatMessageService(
      Number(req.params.id),
      req.user,
      {
        content: req.body?.content,
        quickActionKey: req.body?.quickActionKey,
        channel: req.body?.channel,
      },
      io
    );
    res.status(201).json({
      success: true,
      data: msg,
    });
  } catch (err) {
    res.status(err.statusCode || 400).json({
      success: false,
      message: err.message,
    });
  }
};
