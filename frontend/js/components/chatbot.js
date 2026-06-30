'use strict';

/**
 * Chatbot Component
 * Provides an AI-powered assistant for Q-Service360
 * Floating chat button with modal interface
 */
const Chatbot = (() => {
  let _isOpen = false;
  let _messageHistory = [];
  const _styles = `
    /* ── CHATBOT STYLES ── */
    .chatbot-button {
      position: fixed;
      bottom: 24px;
      right: 24px;
      width: 56px;
      height: 56px;
      border-radius: 50%;
      background: linear-gradient(135deg, #2563eb, #1d4ed8);
      color: #fff;
      border: none;
      cursor: pointer;
      font-size: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 20px rgba(37, 99, 235, 0.4);
      transition: all 0.2s;
      z-index: 800;
    }

    .chatbot-button:hover {
      transform: scale(1.1);
      box-shadow: 0 6px 28px rgba(37, 99, 235, 0.6);
    }

    .chatbot-button.hidden {
      display: none;
    }

    /* ── CHAT MODAL ── */
    .chatbot-modal {
      position: fixed;
      bottom: 100px;
      right: 24px;
      width: 400px;
      max-width: 90vw;
      height: 600px;
      background: var(--modal-bg);
      border: 1px solid var(--card-border);
      border-radius: 14px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.25);
      display: none;
      flex-direction: column;
      z-index: 801;
      overflow: hidden;
    }

    .chatbot-modal.open {
      display: flex;
    }

    .chatbot-header {
      padding: 16px;
      border-bottom: 1px solid var(--card-border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background: var(--kpi-bg);
    }

    .chatbot-title {
      font-size: 13px;
      font-weight: 700;
      color: var(--text-1);
    }

    .chatbot-close {
      width: 28px;
      height: 28px;
      background: transparent;
      border: none;
      cursor: pointer;
      color: var(--text-3);
      font-size: 18px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 6px;
      transition: background 0.15s;
    }

    .chatbot-close:hover {
      background: var(--row-hover);
    }

    .chatbot-messages {
      flex: 1;
      overflow-y: auto;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .chat-message {
      display: flex;
      gap: 8px;
      animation: slideIn 0.3s ease-out;
    }

    @keyframes slideIn {
      from {
        opacity: 0;
        transform: translateY(10px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    .chat-message.user {
      justify-content: flex-end;
    }

    .chat-bubble {
      max-width: 85%;
      padding: 10px 14px;
      border-radius: 10px;
      font-size: 12px;
      line-height: 1.4;
      word-wrap: break-word;
    }

    .chat-message.user .chat-bubble {
      background: var(--accent);
      color: #fff;
      border-radius: 10px 2px 10px 10px;
    }

    .chat-message.assistant .chat-bubble {
      background: var(--row-hover);
      color: var(--text-1);
      border-radius: 2px 10px 10px 10px;
    }

    .chat-message.error .chat-bubble {
      background: var(--pill-red-bg);
      color: var(--pill-red-text);
    }

    .chat-typing {
      display: flex;
      gap: 4px;
      align-items: center;
      padding: 10px 14px;
    }

    .chat-typing span {
      width: 6px;
      height: 6px;
      background: var(--text-3);
      border-radius: 50%;
      animation: typing 1.4s infinite;
    }

    .chat-typing span:nth-child(2) {
      animation-delay: 0.2s;
    }

    .chat-typing span:nth-child(3) {
      animation-delay: 0.4s;
    }

    @keyframes typing {
      0%, 60%, 100% {
        transform: translateY(0);
        opacity: 0.5;
      }
      30% {
        transform: translateY(-8px);
        opacity: 1;
      }
    }

    .chatbot-input-area {
      padding: 12px;
      border-top: 1px solid var(--card-border);
      display: flex;
      gap: 8px;
    }

    .chatbot-input {
      flex: 1;
      background: var(--input-bg);
      border: 1px solid var(--input-border);
      border-radius: 7px;
      padding: 8px 12px;
      color: var(--text-1);
      font-size: 12px;
      transition: border-color 0.15s;
    }

    .chatbot-input:focus {
      outline: none;
      border-color: var(--accent);
      box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
    }

    .chatbot-input::placeholder {
      color: var(--text-4);
    }

    .chatbot-send {
      width: 32px;
      height: 32px;
      background: var(--accent);
      color: #fff;
      border: none;
      border-radius: 7px;
      cursor: pointer;
      font-size: 16px;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.15s;
    }

    .chatbot-send:hover:not(:disabled) {
      background: var(--accent-hover);
    }

    .chatbot-send:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    @media (max-width: 600px) {
      .chatbot-modal {
        width: calc(100vw - 32px);
        height: 70vh;
        bottom: auto;
        right: 16px;
        left: 16px;
      }

      .chatbot-button {
        width: 48px;
        height: 48px;
        font-size: 20px;
      }
    }
  `;

  function _init() {
    // Create and inject styles
    const styleEl = document.createElement('style');
    styleEl.textContent = _styles;
    document.head.appendChild(styleEl);

    // Create chatbot elements
    const container = document.createElement('div');
    container.id = 'chatbot-container';

    // Chat button
    const button = document.createElement('button');
    button.id = 'chatbot-button';
    button.className = 'chatbot-button';
    button.title = 'Chat with AI Assistant';
    button.innerHTML = '💬';
    button.onclick = _toggleChat;

    // Chat modal
    const modal = document.createElement('div');
    modal.id = 'chatbot-modal';
    modal.className = 'chatbot-modal';

    // Header
    const header = document.createElement('div');
    header.className = 'chatbot-header';
    header.innerHTML = `
      <div class="chatbot-title">Q-Service360 Assistant</div>
      <button class="chatbot-close" onclick="Chatbot.close()">✕</button>
    `;

    // Messages area
    const messages = document.createElement('div');
    messages.id = 'chatbot-messages';
    messages.className = 'chatbot-messages';

    // Input area
    const inputArea = document.createElement('div');
    inputArea.className = 'chatbot-input-area';
    inputArea.innerHTML = `
      <input
        type="text"
        id="chatbot-input"
        class="chatbot-input"
        placeholder="Ask about features, navigation..."
        onkeypress="if(event.key==='Enter') Chatbot.sendMessage();"
      />
      <button class="chatbot-send" id="chatbot-send-btn" onclick="Chatbot.sendMessage()">
        ➤
      </button>
    `;

    modal.appendChild(header);
    modal.appendChild(messages);
    modal.appendChild(inputArea);

    container.appendChild(button);
    container.appendChild(modal);

    document.body.appendChild(container);

    // Load message history from localStorage
    _loadHistory();
    _displayWelcome();
  }

  function _toggleChat() {
    _isOpen ? _closeChat() : _openChat();
  }

  function _openChat() {
    _isOpen = true;
    const modal = document.getElementById('chatbot-modal');
    modal.classList.add('open');

    // Show welcome message if no history
    if (_messageHistory.length === 0) {
      _displayWelcome();
    }

    setTimeout(() => {
      document.getElementById('chatbot-input').focus();
    }, 100);
  }

  function _closeChat() {
    _isOpen = false;
    document.getElementById('chatbot-modal').classList.remove('open');
  }

  function _displayWelcome() {
    const messagesEl = document.getElementById('chatbot-messages');
    if (!messagesEl) return;

    // Clear existing messages if showing welcome
    const existingMessages = messagesEl.querySelectorAll('.chat-message');
    if (_messageHistory.length === 0 && existingMessages.length === 0) {
      // Welcome message
      const welcomeMsg = document.createElement('div');
      welcomeMsg.className = 'chat-message assistant';
      welcomeMsg.innerHTML = `
        <div class="chat-bubble" style="background: #f0f9ff; border-left: 4px solid #0084ff;">
          <div style="font-weight: 600; color: #0084ff; margin-bottom: 10px; font-size: 1em;">👋 Hello! Welcome to Q-Service360</div>
          <div style="color: #333; font-size: 0.95em; line-height: 1.6; margin-bottom: 8px;">
            I'm here to help! Ask me about:
          </div>
          <div style="color: #555; font-size: 0.9em; margin: 8px 0;">
            <div>• 👥 Contacts management</div>
            <div>• 🔌 Chargers & CMC</div>
            <div>• 💰 Payments</div>
            <div>• 🎫 Tickets</div>
            <div>• ⚙️ Configuration</div>
          </div>
          <div style="margin-top: 10px; color: #0084ff; font-size: 0.9em;">💡 <strong>Pick a suggestion below or just ask!</strong></div>
        </div>
      `;
      messagesEl.appendChild(welcomeMsg);

      // Add suggested questions
      const suggestedMsg = document.createElement('div');
      suggestedMsg.className = 'chat-message assistant';
      suggestedMsg.innerHTML = _formatSuggestedQuestions();
      messagesEl.appendChild(suggestedMsg);

      _scrollToBottom();
    }
  }

  function _addMessage(text, sender = 'user', isFormatted = false) {
    const messagesEl = document.getElementById('chatbot-messages');
    const msg = document.createElement('div');
    msg.className = `chat-message ${sender}`;

    if (sender === 'typing') {
      msg.innerHTML = `
        <div class="chat-typing">
          <span></span>
          <span></span>
          <span></span>
        </div>
      `;
    } else if (isFormatted) {
      msg.innerHTML = `<div class="chat-bubble">${text}</div>`;
    } else {
      msg.innerHTML = `<div class="chat-bubble">${_escapeHtml(text)}</div>`;
    }

    messagesEl.appendChild(msg);
    _scrollToBottom();

    return msg;
  }

  function _formatFaqResponse(text) {
    // Check if this is a FAQ response
    if (!text.includes('Found in FAQ') && !text.includes('Q:')) {
      return false; // Not a FAQ response
    }

    // Parse FAQ responses and format nicely
    const faqHtml = text
      .replace(/\*\*Q: /g, '<strong style="color: #2563eb;">Q: ')
      .replace(/\*\*A:\*\*/g, '</strong><br><strong style="color: #059669;">A:</strong>')
      .replace(/\*\*/g, '<strong>')
      .replace(/\*\*/g, '</strong>')
      .replace(/Found in FAQ:/g, '<strong style="color: #2563eb; font-size: 0.95em;">📚 Found in FAQ:</strong>')
      .replace(/\n/g, '<br>')
      .replace(/\d\. \*\*Q:/g, (match) => `<br><br><strong style="color: #2563eb;">Q:`)
      .trim();

    return `<div style="line-height: 1.6; font-size: 0.9em;">${faqHtml}</div>`;
  }

  function _formatSuggestedQuestions() {
    const suggestions = [
      'How do I add a contact?',
      'How do I create a ticket?',
      'How do I edit a payment?',
      'How do I exclude a charger?',
      'Where is the Configuration page?'
    ];

    const html = `
      <div style="background: #f0f4f8; padding: 12px; border-radius: 8px; margin-top: 8px;">
        <div style="font-size: 0.85em; color: #64748b; margin-bottom: 8px;"><strong>💡 Try asking about:</strong></div>
        <div style="display: flex; flex-direction: column; gap: 6px;">
          ${suggestions.map((q, i) => `
            <button onclick="Chatbot.sendMessage('${q}')"
              style="background: white; border: 1px solid #e2e8f0; padding: 8px 10px; border-radius: 6px; cursor: pointer; text-align: left; font-size: 0.85em; color: #2563eb; transition: all 0.2s;"
              onmouseover="this.style.background='#eff6ff'; this.style.borderColor='#2563eb';"
              onmouseout="this.style.background='white'; this.style.borderColor='#e2e8f0';">
              ${q}
            </button>
          `).join('')}
        </div>
      </div>
    `;
    return html;
  }

  function _scrollToBottom() {
    const messagesEl = document.getElementById('chatbot-messages');
    setTimeout(() => {
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }, 0);
  }

  function _escapeHtml(text) {
    const map = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    };
    return text.replace(/[&<>"']/g, m => map[m]);
  }

  async function _sendMessage(text) {
    if (!text.trim()) return;

    // Clear welcome message when first message is sent
    if (_messageHistory.length === 0) {
      const messagesEl = document.getElementById('chatbot-messages');
      messagesEl.innerHTML = '';
    }

    // Add user message to display and history
    _addMessage(text, 'user');
    _messageHistory.push({ role: 'user', text });
    _saveHistory();

    // Clear input
    document.getElementById('chatbot-input').value = '';
    document.getElementById('chatbot-send-btn').disabled = true;

    // Show typing indicator
    const typingMsg = _addMessage('', 'typing');

    try {
      // Get current page from app if available
      let context = null;
      if (window.App && window.App.currentPage) {
        context = window.App.currentPage();
      }

      // Send to backend
      const response = await fetch('/api/chatbot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          message: text,
          context: context
        })
      });

      // Remove typing indicator
      typingMsg.remove();

      if (response.ok) {
        const data = await response.json();
        const assistantText = data.response || 'Sorry, I could not generate a response.';

        // Check if this is a FAQ response and format accordingly
        const formattedFaq = _formatFaqResponse(assistantText);
        if (formattedFaq) {
          _addMessage(formattedFaq, 'assistant', true);
        } else if (assistantText.includes("couldn't find") || assistantText.includes("not find")) {
          // No answer found - show suggestions
          const suggestedHtml = assistantText + _formatSuggestedQuestions();
          _addMessage(suggestedHtml, 'assistant', true);
        } else {
          _addMessage(assistantText, 'assistant');
        }

        _messageHistory.push({ role: 'assistant', text: assistantText });
        _saveHistory();
      } else {
        const error = await response.json();
        const errorMsg = error.error || 'An error occurred';
        _addMessage('Sorry, I encountered an error: ' + errorMsg, 'error');
      }
    } catch (e) {
      // Remove typing indicator
      typingMsg.remove();
      _addMessage('Sorry, could not connect to chatbot service.', 'error');
      console.error('Chatbot error:', e);
    } finally {
      document.getElementById('chatbot-send-btn').disabled = false;
      document.getElementById('chatbot-input').focus();
    }
  }

  function _loadHistory() {
    try {
      const stored = localStorage.getItem('chatbot_history');
      if (stored) {
        const parsed = JSON.parse(stored);
        _messageHistory = Array.isArray(parsed) ? parsed.slice(-20) : []; // Keep last 20 messages
      } else {
        _messageHistory = [];
      }
    } catch (e) {
      console.warn('Could not load chat history:', e);
      _messageHistory = [];
    }
  }

  function _saveHistory() {
    try {
      localStorage.setItem('chatbot_history', JSON.stringify(_messageHistory));
    } catch (e) {
      console.warn('Could not save chat history:', e);
    }
  }

  // Public API
  return {
    init: _init,
    open: _openChat,
    close: _closeChat,
    toggle: _toggleChat,
    sendMessage: (text) => {
      if (text) {
        // Called with text (from suggested questions)
        _sendMessage(text);
      } else {
        // Called from input
        const input = document.getElementById('chatbot-input');
        _sendMessage(input.value);
      }
    }
  };
})();

// Auto-initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', Chatbot.init);
} else {
  Chatbot.init();
}
