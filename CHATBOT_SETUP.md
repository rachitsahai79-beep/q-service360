# Q-Service360 Chatbot Setup Guide

## Overview

The Q-Service360 application now includes an intelligent AI-powered chatbot assistant built with OpenAI's GPT-4o Mini. The chatbot provides helpful guidance on using the application, including navigation, feature usage, workflows, and best practices.

## Features

- **Floating Chat Button**: Always accessible from the bottom-right corner of the app
- **Smart Context Awareness**: The chatbot knows which page you're currently on
- **Message History**: Chat history is saved locally in your browser
- **Responsive Design**: Works on desktop and mobile devices
- **Knowledge Base**: Trained on all Q-Service360 features including:
  - Contacts management (CRUD, search, import)
  - Chargers and CMC dashboard
  - Payment management and editing
  - Ticket creation and workflow
  - Configuration settings
  - Navigation and user workflows

## Setup Requirements

### 1. Install Dependencies

The chatbot requires the OpenAI Python SDK. Install it using:

```bash
pip install openai==1.42.0
```

Or if using the requirements.txt:

```bash
pip install -r backend/requirements.txt
```

### 2. Configure API Key

The chatbot uses the OpenAI API. You need to set the `OPENAI_API_KEY` environment variable.

**Get Your API Key:**
1. Go to https://platform.openai.com/api-keys
2. Sign in or create an account
3. Click "Create new secret key"
4. Copy the key (starts with `sk-`)

**On Windows (CMD):**
```cmd
set OPENAI_API_KEY=sk-...your-key...
```

**On Windows (PowerShell):**
```powershell
$env:OPENAI_API_KEY="sk-...your-key..."
```

**On Linux/Mac:**
```bash
export OPENAI_API_KEY="sk-...your-key..."
```

**In .env file (if using python-dotenv):**
```
OPENAI_API_KEY=sk-...your-key...
```

## Architecture

### Backend

**File:** `backend/services/chatbot_service.py`
- OpenAI GPT-4o Mini API integration
- Comprehensive system prompt with Q-Service360 knowledge base
- Error handling and response generation
- Max response length: 500 tokens

**File:** `backend/routes/chatbot.py`
- Flask endpoint: `POST /api/chatbot`
- Requires user authentication
- Accepts JSON: `{ "message": "user question", "context": "current page" }`
- Returns: `{ "response": "assistant answer", "success": true }`

### Frontend

**File:** `frontend/js/components/chatbot.js`
- Standalone chatbot component (no external dependencies)
- Floating chat button (bottom-right corner)
- Chat modal with message history
- Auto-saves conversation to browser localStorage
- Responsive design with CSS animations

## Usage

### For Users

1. **Open Chat**: Click the blue 💬 button in the bottom-right corner
2. **Ask a Question**: Type your question in the input field
3. **Get Help**: Press Enter or click the send button
4. **Close Chat**: Click the ✕ button to minimize

### Example Questions

- "How do I add a new contact?"
- "How do I exclude a charger from CMC?"
- "Where do I edit payments?"
- "How do I create a ticket?"
- "What is the CMC dashboard?"
- "How do I access the configuration page?"
- "How do I import missing customers?"

### For Developers

**API Endpoint:**
```javascript
POST /api/chatbot
Content-Type: application/json

{
  "message": "How do I add a contact?",
  "context": "cmc-contacts"  // optional
}

Response:
{
  "response": "To add a new contact, go to CMC > Contacts...",
  "success": true
}
```

## System Prompt Knowledge Base

The chatbot has been trained with detailed knowledge of:

1. **Contacts Management**
   - Creating, reading, updating, deleting contacts
   - Searching and filtering
   - Importing missing contacts from chargers
   - Data completeness tracking

2. **Chargers & CMC**
   - Charger Master view and management
   - CMC status meanings (Active, Inactive, In-Setup, Discontinued)
   - Exclusion functionality and reasons
   - Payment tracking per charger

3. **CMC Dashboard**
   - Payment summary cards
   - Payment history and trends
   - Active charger count
   - Contract information

4. **Payments**
   - Payment creation and editing
   - Payment status tracking
   - Auto-calculation of totals
   - Payment date and amount management

5. **Tickets**
   - Ticket creation workflow
   - Status management (Open, In Progress, On Hold, Completed)
   - Priority levels
   - Assignment and escalation
   - Ticket dashboard overview

6. **Configuration (Admin)**
   - System settings access
   - Admin panel navigation
   - Configuration editing
   - Permission management

7. **Navigation**
   - Sidebar menu structure
   - Page shortcuts
   - Role-based access (Admin vs User)
   - Theme toggle and preferences

## Error Handling

The chatbot includes robust error handling:

- **Missing API Key**: Returns "Chatbot service is not properly configured"
- **API Errors**: Returns safe error messages without exposing sensitive details
- **Network Errors**: Displays "Could not connect to chatbot service"
- **Empty Messages**: Prompts user to ask a question

## Performance

- **Response Time**: Typically 1-3 seconds depending on API latency
- **Token Usage**: Messages are kept under 500 characters for efficiency
- **Message History**: Limited to last 20 messages per session (localStorage)
- **Model**: Uses Claude 3.5 Sonnet (most capable, optimized for cost)

## Browser Support

The chatbot works on all modern browsers:
- Chrome/Edge 90+
- Firefox 88+
- Safari 14+
- Mobile browsers (iOS Safari, Chrome Android)

## Testing

### Manual Testing

1. Start the app: `python backend/app.py`
2. Log in as a user
3. Click the chatbot button (💬) in bottom-right
4. Ask questions like:
   - "How do I add a contact?"
   - "What is the CMC dashboard?"
   - "How do I create a ticket?"

### Troubleshooting

**Chatbot button doesn't appear:**
- Check browser console for errors
- Verify `chatbot.js` is loaded in app.html
- Ensure JavaScript is enabled

**"Service not configured" error:**
- Check that `ANTHROPIC_API_KEY` is set
- Verify the API key is valid and has API access enabled
- Check server logs for detailed error messages

**"Could not connect" error:**
- Verify the backend server is running
- Check network requests in browser DevTools
- Ensure `POST /api/chatbot` endpoint is registered

## Customization

### Modifying System Prompt

Edit the `SYSTEM_PROMPT` in `backend/services/chatbot_service.py` to:
- Add new knowledge about features
- Update workflows or UI descriptions
- Change response tone or style
- Add/remove example questions

### Styling the Chat UI

Edit the `_styles` in `frontend/js/components/chatbot.js` to:
- Change colors and gradients
- Adjust modal size or position
- Modify animations
- Update responsive breakpoints

### Response Length

Adjust `max_tokens=500` in the Claude API call to control response length.

## Security & Privacy

- **Authentication**: Chatbot requires user login
- **User Context**: Username is passed to API but not logged
- **Message History**: Stored locally in browser (not sent to Claude)
- **API Key**: Stored server-side, never exposed to frontend
- **Conversations**: Not persisted on server, only in user's browser

## Cost Considerations

- **Pricing**: Claude API is billed per token
- **Typical Cost**: ~$0.01-0.05 per message (depends on response length)
- **Cost Control**: Messages are limited to 500 chars output
- **Caching**: Consider implementing prompt caching for frequently asked questions

## Future Enhancements

Potential improvements:
- Multi-turn conversations with context memory
- FAQ caching to reduce API calls
- User feedback ratings for responses
- Admin dashboard for chatbot usage analytics
- Integration with help documentation links
- Knowledge base updates without redeployment

## Support

For issues or questions:
1. Check error messages in browser console
2. Review server logs: `backend/logs/`
3. Verify API key configuration
4. Test with a simple question like "Hello"
5. Check network requests in DevTools

## Files Modified/Created

**Created:**
- `backend/services/chatbot_service.py` - Chatbot service with Claude integration
- `backend/routes/chatbot.py` - API endpoint
- `frontend/js/components/chatbot.js` - Chat UI component
- `CHATBOT_SETUP.md` - This documentation

**Modified:**
- `backend/app.py` - Added chatbot blueprint registration
- `backend/requirements.txt` - Added anthropic dependency
- `frontend/app.html` - Added chatbot.js script tag

## Version Information

- Anthropic SDK: 0.39.0
- Claude Model: claude-3-5-sonnet-20241022
- Frontend: Vanilla JavaScript (no dependencies)
- Backend: Flask 3.0.3
