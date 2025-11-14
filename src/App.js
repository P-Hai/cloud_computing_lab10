import React, { useState, useEffect, useRef } from "react";
import {
  Send,
  User,
  Clock,
  MessageCircle,
  RefreshCw,
  LogOut,
} from "lucide-react";

// ⚠️ QUAN TRỌNG: Thay thế bằng thông tin từ AppSync Settings của bạn
const APPSYNC_CONFIG = {
  API_URL:
    "https://cwncvg7mbzgethtry42a2nrtri.appsync-api.ap-southeast-1.amazonaws.com/graphql",
  API_KEY: "da2-xxwxxtlqr5g3jlp55ulln5a4oy",
  REGION: "ap-southeast-1",
};

const ChatApp = () => {
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState("");
  const [sender, setSender] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showNameInput, setShowNameInput] = useState(true);
  const [error, setError] = useState("");
  const messagesEndRef = useRef(null);
  const subscriptionRef = useRef(null);

  // GraphQL Queries
  const LIST_MESSAGES_QUERY = `
    query ListMessages {
      listMessages {
        id
        content
        sender
        createdAt
      }
    }
  `;

  const SEND_MESSAGE_MUTATION = `
    mutation SendMessage($content: String!, $sender: String!) {
      sendMessage(content: $content, sender: $sender) {
        id
        content
        sender
        createdAt
      }
    }
  `;

  const SUBSCRIPTION_QUERY = `
    subscription OnSendMessage {
      onSendMessage {
        id
        content
        sender
        createdAt
      }
    }
  `;

  // Fetch tin nhắn từ API
  const fetchMessages = async () => {
    try {
      const response = await fetch(APPSYNC_CONFIG.API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": APPSYNC_CONFIG.API_KEY,
        },
        body: JSON.stringify({ query: LIST_MESSAGES_QUERY }),
      });

      const result = await response.json();

      if (result.errors) {
        console.error("GraphQL Errors:", result.errors);
        setError("Lỗi tải tin nhắn: " + result.errors[0].message);
        return;
      }

      if (result.data && result.data.listMessages) {
        const sortedMessages = [...result.data.listMessages].sort(
          (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
        );
        setMessages(sortedMessages);
        setError("");
      }
    } catch (err) {
      console.error("Fetch Error:", err);
      setError("Không thể kết nối API. Kiểm tra API URL và API Key!");
    }
  };

  // Gửi tin nhắn
  const handleSendMessage = async () => {
    if (!newMessage.trim() || !sender.trim()) return;

    setIsLoading(true);
    setError("");

    try {
      const response = await fetch(APPSYNC_CONFIG.API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": APPSYNC_CONFIG.API_KEY,
        },
        body: JSON.stringify({
          query: SEND_MESSAGE_MUTATION,
          variables: {
            content: newMessage.trim(),
            sender: sender.trim(),
          },
        }),
      });

      const result = await response.json();

      if (result.errors) {
        console.error("Send Message Errors:", result.errors);
        setError("Lỗi gửi tin nhắn: " + result.errors[0].message);
        return;
      }

      if (result.data && result.data.sendMessage) {
        setNewMessage("");
        setError("");
      }
    } catch (err) {
      console.error("Send Error:", err);
      setError("Không thể gửi tin nhắn!");
    } finally {
      setIsLoading(false);
    }
  };

  // Setup WebSocket Subscription
  const setupSubscription = () => {
    try {
      const wsUrl = APPSYNC_CONFIG.API_URL.replace("https://", "wss://")
        .replace("appsync-api", "appsync-realtime-api")
        .replace("/graphql", "/graphql/realtime");

      const host = new URL(APPSYNC_CONFIG.API_URL).host;

      const header = {
        host: host,
        "x-api-key": APPSYNC_CONFIG.API_KEY,
      };

      const base64Header = btoa(JSON.stringify(header));
      const payload = btoa(JSON.stringify({}));
      const wsConnection = `${wsUrl}?header=${base64Header}&payload=${payload}`;

      const ws = new WebSocket(wsConnection, "graphql-ws");

      ws.onopen = () => {
        console.log("✅ WebSocket Connected");
        ws.send(JSON.stringify({ type: "connection_init" }));
      };

      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        console.log("WebSocket Message:", data.type);

        if (data.type === "connection_ack") {
          console.log("✅ Connection Acknowledged");
          ws.send(
            JSON.stringify({
              id: "1",
              type: "start",
              payload: {
                data: JSON.stringify({
                  query: SUBSCRIPTION_QUERY,
                }),
                extensions: {
                  authorization: {
                    "x-api-key": APPSYNC_CONFIG.API_KEY,
                    host: host,
                  },
                },
              },
            })
          );
        } else if (data.type === "start_ack") {
          console.log("✅ Subscription Started");
        } else if (data.type === "data") {
          console.log("📩 New Message Received:", data.payload.data);
          const newMsg = data.payload.data.onSendMessage;

          setMessages((prev) => {
            const exists = prev.find((m) => m.id === newMsg.id);
            if (exists) return prev;

            const updated = [...prev, newMsg];
            return updated.sort(
              (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
            );
          });
        } else if (data.type === "error") {
          console.error("WebSocket Error:", data);
        }
      };

      ws.onerror = (error) => {
        console.error("WebSocket Error:", error);
      };

      ws.onclose = () => {
        console.log("❌ WebSocket Disconnected");
      };

      subscriptionRef.current = ws;
    } catch (error) {
      console.error("Setup Subscription Error:", error);
    }
  };

  // Auto scroll to bottom
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Khởi tạo khi vào chat
  useEffect(() => {
    if (!showNameInput) {
      fetchMessages();
      setupSubscription();
    }

    return () => {
      if (subscriptionRef.current) {
        subscriptionRef.current.close();
      }
    };
  }, [showNameInput]);

  // Auto scroll khi có tin nhắn mới
  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Format time
  const formatTime = (timestamp) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const formatDate = (timestamp) => {
    const date = new Date(timestamp);
    const today = new Date();

    if (date.toDateString() === today.toDateString()) {
      return "Hôm nay";
    }

    return date.toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  };

  // Handle Enter key
  const handleKeyPress = (e, action) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      action();
    }
  };

  const startChat = () => {
    if (sender.trim()) {
      setShowNameInput(false);
    }
  };

  const handleLogout = () => {
    if (subscriptionRef.current) {
      subscriptionRef.current.close();
    }
    setMessages([]);
    setSender("");
    setShowNameInput(true);
    setError("");
  };

  // ========================================
  // MÀN HÌNH NHẬP TÊN - CLEAN & MINIMAL
  // ========================================
  if (showNameInput) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl shadow-xl p-10 max-w-md w-full">
          {/* Icon & Title */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-blue-500 rounded-2xl mb-4 shadow-lg">
              <MessageCircle className="w-8 h-8 text-white" strokeWidth={2.5} />
            </div>
            <h1 className="text-3xl font-bold text-gray-900 mb-2">
              Realtime Chat
            </h1>
            <p className="text-gray-500 text-sm">
              Trò chuyện với mọi người trong thời gian thực
            </p>
          </div>

          {/* Form Input */}
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Tên hiển thị
              </label>
              <input
                type="text"
                value={sender}
                onChange={(e) => setSender(e.target.value)}
                onKeyPress={(e) => handleKeyPress(e, startChat)}
                placeholder="Nhập tên của bạn..."
                className="w-full px-4 py-3 bg-gray-50 border border-gray-300 rounded-xl focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none transition-all duration-200"
                maxLength={20}
                autoFocus
              />
            </div>

            <button
              onClick={startChat}
              disabled={!sender.trim()}
              className="w-full bg-blue-500 hover:bg-blue-600 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-semibold py-3 rounded-xl transition-all duration-200 shadow-md hover:shadow-lg transform hover:scale-[1.02] active:scale-[0.98]"
            >
              Bắt đầu trò chuyện
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ========================================
  // MÀN HÌNH CHAT CHÍNH - MODERN & CLEAN
  // ========================================
  return (
    <div className="flex flex-col h-screen bg-gray-50">
      {/* ========== HEADER ========== */}
      <header className="bg-white border-b border-gray-200 shadow-sm">
        <div className="max-w-5xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            {/* Left: App Info */}
            <div className="flex items-center space-x-3">
              <div className="bg-blue-500 p-2 rounded-lg">
                <MessageCircle
                  className="w-5 h-5 text-white"
                  strokeWidth={2.5}
                />
              </div>
              <div>
                <h1 className="text-lg font-semibold text-gray-900">
                  Realtime Chat
                </h1>
                <p className="text-xs text-gray-500">
                  {messages.length} tin nhắn
                </p>
              </div>
            </div>

            {/* Right: User Info & Actions */}
            <div className="flex items-center space-x-3">
              <button
                onClick={fetchMessages}
                className="p-2 text-gray-500 hover:text-blue-500 hover:bg-blue-50 rounded-lg transition-all duration-200"
                title="Làm mới"
              >
                <RefreshCw className="w-5 h-5" strokeWidth={2} />
              </button>

              <div className="flex items-center space-x-2 bg-gray-100 px-4 py-2 rounded-full">
                <User className="w-4 h-4 text-gray-600" strokeWidth={2} />
                <span className="text-sm font-medium text-gray-700">
                  {sender}
                </span>
              </div>

              <button
                onClick={handleLogout}
                className="p-2 text-gray-500 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all duration-200"
                title="Đăng xuất"
              >
                <LogOut className="w-5 h-5" strokeWidth={2} />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* ========== ERROR MESSAGE ========== */}
      {error && (
        <div className="max-w-5xl mx-auto w-full px-6 pt-4">
          <div className="bg-red-50 border border-red-200 rounded-xl p-4">
            <div className="flex items-start space-x-3">
              <div className="flex-shrink-0">
                <svg
                  className="w-5 h-5 text-red-500 mt-0.5"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                >
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                    clipRule="evenodd"
                  />
                </svg>
              </div>
              <div className="flex-1">
                <h3 className="text-sm font-medium text-red-800">{error}</h3>
                <p className="text-xs text-red-600 mt-1">
                  Vui lòng kiểm tra cấu hình API URL và API Key
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========== MESSAGES AREA ========== */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto px-6 py-6">
          {messages.length === 0 ? (
            // Empty State
            <div className="flex flex-col items-center justify-center h-full min-h-[400px] text-center">
              <div className="bg-gray-100 p-6 rounded-2xl mb-4">
                <MessageCircle
                  className="w-12 h-12 text-gray-400 mx-auto"
                  strokeWidth={1.5}
                />
              </div>
              <h3 className="text-lg font-semibold text-gray-700 mb-2">
                Chưa có tin nhắn
              </h3>
              <p className="text-sm text-gray-500 max-w-sm">
                Hãy bắt đầu cuộc trò chuyện bằng cách gửi tin nhắn đầu tiên!
              </p>
            </div>
          ) : (
            // Messages List
            <div className="space-y-6">
              {messages.map((msg, index) => {
                const isOwnMessage = msg.sender === sender;
                const showDate =
                  index === 0 ||
                  formatDate(messages[index - 1].createdAt) !==
                    formatDate(msg.createdAt);

                return (
                  <div key={msg.id}>
                    {/* Date Divider */}
                    {showDate && (
                      <div className="flex items-center justify-center my-6">
                        <div className="bg-gray-200 text-gray-600 text-xs font-medium px-4 py-1.5 rounded-full">
                          {formatDate(msg.createdAt)}
                        </div>
                      </div>
                    )}

                    {/* Message Bubble */}
                    <div
                      className={`flex ${
                        isOwnMessage ? "justify-end" : "justify-start"
                      }`}
                    >
                      <div
                        className={`max-w-md px-4 py-3 rounded-2xl shadow-sm ${
                          isOwnMessage
                            ? "bg-blue-500 text-white rounded-br-md"
                            : "bg-white text-gray-800 rounded-bl-md border border-gray-200"
                        }`}
                      >
                        {/* Sender Name (for other users) */}
                        {!isOwnMessage && (
                          <div className="flex items-center space-x-1.5 mb-1.5">
                            <div className="w-5 h-5 bg-gradient-to-br from-blue-400 to-blue-600 rounded-full flex items-center justify-center">
                              <span className="text-[10px] font-semibold text-white">
                                {msg.sender.charAt(0).toUpperCase()}
                              </span>
                            </div>
                            <span className="text-xs font-semibold text-blue-600">
                              {msg.sender}
                            </span>
                          </div>
                        )}

                        {/* Message Content */}
                        <p className="text-[15px] leading-relaxed break-words whitespace-pre-wrap">
                          {msg.content}
                        </p>

                        {/* Timestamp */}
                        <div
                          className={`flex items-center justify-end space-x-1 mt-2 text-xs ${
                            isOwnMessage ? "text-blue-100" : "text-gray-400"
                          }`}
                        >
                          <Clock className="w-3 h-3" strokeWidth={2} />
                          <span>{formatTime(msg.createdAt)}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>
      </div>

      {/* ========== INPUT AREA ========== */}
      <div className="bg-white border-t border-gray-200 shadow-lg">
        <div className="max-w-5xl mx-auto px-6 py-4">
          <div className="flex items-end space-x-3">
            {/* Input Field */}
            <div className="flex-1">
              <textarea
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                onKeyPress={(e) => handleKeyPress(e, handleSendMessage)}
                placeholder="Nhập tin nhắn..."
                rows="1"
                disabled={isLoading}
                className="w-full px-4 py-3 bg-gray-50 border border-gray-300 rounded-2xl focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none resize-none transition-all duration-200 text-[15px]"
                style={{ minHeight: "48px", maxHeight: "120px" }}
              />
            </div>

            {/* Send Button */}
            <button
              onClick={handleSendMessage}
              disabled={isLoading || !newMessage.trim()}
              className="flex-shrink-0 bg-blue-500 hover:bg-blue-600 disabled:bg-gray-300 disabled:cursor-not-allowed text-white p-3 rounded-2xl transition-all duration-200 shadow-md hover:shadow-lg transform hover:scale-105 active:scale-95"
            >
              {isLoading ? (
                <RefreshCw className="w-5 h-5 animate-spin" strokeWidth={2.5} />
              ) : (
                <Send className="w-5 h-5" strokeWidth={2.5} />
              )}
            </button>
          </div>

          {/* Helper Text */}
          <p className="text-xs text-gray-400 mt-2 text-center">
            Nhấn Enter để gửi tin nhắn
          </p>
        </div>
      </div>
    </div>
  );
};

export default ChatApp;
