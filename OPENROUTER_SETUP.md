# OpenRouter Setup Guide for Q-Service360 Chatbot

## Quick Setup (Copy-Paste Commands)

### Windows PowerShell:

```powershell
# Set OpenRouter environment variables
$env:LLM_API_TYPE = "openai-compatible"
$env:LLM_BASE_URL = "https://openrouter.ai/api/v1"
$env:LLM_API_KEY = "sk-or-v1-YOUR_OPENROUTER_KEY_HERE"
$env:LLM_MODEL = "openai/gpt-oss-120b:free"

# Start Flask app
python backend/app.py
```

### Windows Command Prompt (CMD):

```cmd
REM Set OpenRouter environment variables
set LLM_API_TYPE=openai-compatible
set LLM_BASE_URL=https://openrouter.ai/api/v1
set LLM_API_KEY=sk-or-v1-YOUR_OPENROUTER_KEY_HERE
set LLM_MODEL=openai/gpt-oss-120b:free

REM Start Flask app
python backend/app.py
```

### Linux/Mac Bash:

```bash
# Set OpenRouter environment variables
export LLM_API_TYPE="openai-compatible"
export LLM_BASE_URL="https://openrouter.ai/api/v1"
export LLM_API_KEY="sk-or-v1-YOUR_OPENROUTER_KEY_HERE"
export LLM_MODEL="openai/gpt-oss-120b:free"

# Start Flask app
python backend/app.py
```

---

## Permanent Setup (Windows System Environment Variables)

To make these settings permanent:

1. **Open Environment Variables:**
   - Press `Win + X` → Click **System**
   - Click **Advanced system settings**
   - Click **Environment Variables** button

2. **Add User Variables:**
   - Click **New** button under "User variables"
   - Variable name: `LLM_API_TYPE`
   - Variable value: `openai-compatible`
   - Click OK

3. **Repeat for:**
   ```
   LLM_BASE_URL = https://openrouter.ai/api/v1
   LLM_API_KEY = sk-or-v1-YOUR_OPENROUTER_KEY_HERE
   LLM_MODEL = openai/gpt-oss-120b:free
   ```

4. **Restart Terminal/CMD** for changes to take effect

---

## Configuration Reference

### Environment Variables

| Variable | Value | Description |
|----------|-------|-------------|
| `LLM_API_TYPE` | `openai-compatible` | Use OpenAI-compatible API format |
| `LLM_BASE_URL` | `https://openrouter.ai/api/v1` | OpenRouter API endpoint |
| `LLM_API_KEY` | `sk-or-v1-...` | Your OpenRouter API key |
| `LLM_MODEL` | `openai/gpt-oss-120b:free` | Model to use (free tier) |

### Alternative Models on OpenRouter

**Free Models:**
```
openai/gpt-oss-120b:free       - High quality, completely free
meta-llama/llama-2-70b-chat    - Meta's Llama 2 (free)
mistralai/mistral-7b           - Mistral 7B (free)
```

**Paid Models:**
```
openai/gpt-4-turbo-preview     - Advanced reasoning
openai/gpt-4                   - Most capable
meta-llama/llama-2-70b-chat:nitro - Faster Llama
```

See: https://openrouter.ai/docs/models

---

## How to Get OpenRouter API Key

1. Go to https://openrouter.ai
2. Click **Sign Up** (or log in)
3. Go to **Keys** section
4. Click **Create Key**
5. Copy your API key (starts with `sk-or-v1-`)
6. Use in configuration above

---

## Testing the Configuration

### Quick Test (PowerShell):

```powershell
# Set environment
$env:LLM_API_TYPE = "openai-compatible"
$env:LLM_BASE_URL = "https://openrouter.ai/api/v1"
$env:LLM_API_KEY = "your-key-here"
$env:LLM_MODEL = "openai/gpt-oss-120b:free"

# Test the chatbot
python -c "
import sys
sys.path.insert(0, 'backend')
from services.chatbot_service import _get_api_config
config = _get_api_config()
print('Configuration:')
print(f'  API Type: {config[\"type\"]}')
print(f'  Base URL: {config[\"base_url\"]}')
print(f'  Model: {config[\"model\"]}')
print(f'  API Key: {config[\"api_key\"][:20]}...')
"
```

---

## Starting the App

### With Temporary Variables (per session):

```powershell
# PowerShell
$env:LLM_API_TYPE = "openai-compatible"
$env:LLM_BASE_URL = "https://openrouter.ai/api/v1"
$env:LLM_API_KEY = "sk-or-v1-..."
$env:LLM_MODEL = "openai/gpt-oss-120b:free"
python backend/app.py
```

### With Permanent Variables (system-wide):

```powershell
# After setting system environment variables, just run:
python backend/app.py
```

---

## Supported Providers

### 1. OpenRouter (Recommended)
```
LLM_API_TYPE = openai-compatible
LLM_BASE_URL = https://openrouter.ai/api/v1
LLM_API_KEY = sk-or-v1-...
LLM_MODEL = openai/gpt-oss-120b:free
```

### 2. Ollama (Local)
```
LLM_API_TYPE = openai-compatible
LLM_BASE_URL = http://localhost:11434/v1
LLM_MODEL = llama2
```

### 3. LM Studio (Local)
```
LLM_API_TYPE = openai-compatible
LLM_BASE_URL = http://localhost:1234/v1
LLM_MODEL = local-model
```

### 4. OpenAI (Default)
```
LLM_API_TYPE = openai
OPENAI_API_KEY = sk-...
```

---

## Troubleshooting

### "API Key not found" error
- Check that `LLM_API_KEY` is set correctly
- Verify the key starts with `sk-or-v1-`
- If using system variables, restart terminal

### "Invalid API key" error
- Check your key at https://openrouter.ai/account/keys
- Make sure key has not expired
- Generate a new key if needed

### "Model not found" error
- Check model name spelling
- Visit https://openrouter.ai/docs/models for valid names
- Use `openai/gpt-oss-120b:free` for free tier

### Chatbot returns FAQ instead of API response
- API is working correctly (falls back to FAQ)
- Check server logs for any errors
- Verify API key and base URL are correct

---

## FAQ Fallback

If OpenRouter API is unavailable:
- ✅ Chatbot automatically falls back to FAQ search
- ✅ Users still get helpful answers
- ✅ No errors shown to users
- ✅ FAQ works completely offline

---

## Cost

### OpenRouter Pricing

**Free Models:**
- `openai/gpt-oss-120b:free` - Completely free
- `meta-llama/llama-2-70b-chat` - Free
- `mistralai/mistral-7b` - Free

**Paid Models:**
- Much cheaper than OpenAI
- Pay per token
- See https://openrouter.ai/pricing for details

---

## More Information

- **OpenRouter Docs:** https://openrouter.ai/docs
- **API Keys:** https://openrouter.ai/account/keys
- **Models:** https://openrouter.ai/docs/models
- **Pricing:** https://openrouter.ai/pricing

---

**You're all set!** The chatbot will now use OpenRouter instead of OpenAI. 🚀
