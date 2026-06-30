# Q-Service360 Chatbot - Quick Start Guide

## 5-Minute Setup

### Step 1: Get API Key
1. Visit https://platform.openai.com/api-keys
2. Sign in or create account
3. Create API key
4. Copy the key (starts with `sk-`)

### Step 2: Set Environment Variable

**Windows CMD:**
```cmd
set OPENAI_API_KEY=sk-your-key-here
```

**Windows PowerShell:**
```powershell
$env:OPENAI_API_KEY="sk-your-key-here"
```

**Linux/Mac:**
```bash
export OPENAI_API_KEY="sk-your-key-here"
```

### Step 3: Install Dependencies
```bash
pip install -r backend/requirements.txt
```

The `openai==1.42.0` package is already listed in requirements.txt

### Step 4: Start Application
```bash
python backend/app.py
```

### Step 5: Use Chatbot
1. Open app in browser: http://localhost:8000/app
2. Log in
3. Click blue 💬 button (bottom-right corner)
4. Ask any question about the app!

## Example Questions

- "How do I add a contact?"
- "What does CMC stand for?"
- "How do I create a ticket?"
- "Where is the admin panel?"
- "How do I exclude a charger?"
- "What is the configuration page?"

## What the Chatbot Knows

✓ Contacts - Add, search, import, manage
✓ Chargers - Status, exclusion, CMC integration
✓ CMC - Dashboard, payments, contracts
✓ Payments - Create, edit, status tracking
✓ Tickets - Create, assign, track, workflow
✓ Configuration - System settings (admin)
✓ Navigation - Pages, menus, roles
✓ Best practices - Workflows, tips

## Troubleshooting

**Button doesn't show?**
- Check browser console (F12)
- Clear browser cache
- Verify script loaded in app.html

**"Service not configured" error?**
- Check OPENAI_API_KEY is set
- Restart the application
- Verify API key is valid at https://platform.openai.com/api-keys

**No response?**
- Check internet connection
- Verify API key has API access enabled
- Try a simple question like "Hello"

## Files to Know

- `backend/services/chatbot_service.py` - AI service
- `backend/routes/chatbot.py` - API endpoint
- `frontend/js/components/chatbot.js` - UI component
- `CHATBOT_SETUP.md` - Full documentation
- `CHATBOT_IMPLEMENTATION.md` - Technical details

## Key Features

✓ Floating chat button (always accessible)
✓ Message history (saved locally)
✓ Context-aware (knows current page)
✓ Responsive (mobile-friendly)
✓ No external dependencies (pure JavaScript)
✓ Requires authentication (secure)

## Need Help?

1. Check `CHATBOT_SETUP.md` for detailed setup
2. Review `CHATBOT_IMPLEMENTATION.md` for technical info
3. Check application logs: `backend/logs/`
4. Review browser console: F12 → Console tab

## Cost

- Typical: $0.001-0.01 per message (very low)
- Based on actual token usage
- Using GPT-4o Mini = very cost-effective model
- See pricing: https://openai.com/pricing

That's it! The chatbot is now live in your application.
